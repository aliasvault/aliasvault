//-----------------------------------------------------------------------
// <copyright file="SmsConnectionService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

using AliasServerDb;
using AliasVault.Sms.Providers;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// The SMS provider connection the admin sets up on the admin page. The settings are kept in the server settings table
/// and read on every use, so the API picks up a change right away without a restart.
/// The auth token is not stored in the database: like the other platform secrets (the database password, the JWT key)
/// it is read from the secrets directory, or from an environment variable outside a container, on every use.
/// </summary>
/// <param name="dbContextFactory">The database context factory.</param>
/// <param name="providerFactory">Creates the provider from the stored configuration.</param>
/// <param name="secrets">Supplies the auth token.</param>
/// <param name="timeProvider">The time provider.</param>
public sealed class SmsConnectionService(IAliasServerDbContextFactory dbContextFactory, ISmsProviderFactory providerFactory, ISmsSecrets secrets, TimeProvider timeProvider)
{
    /// <summary>
    /// Server setting key of the provider name.
    /// </summary>
    public const string ProviderKey = "SmsProvider";

    /// <summary>
    /// Server setting key of the public webhook base URL.
    /// </summary>
    public const string WebhookBaseUrlKey = "SmsWebhookBaseUrl";

    /// <summary>
    /// Server setting key of the Twilio account SID.
    /// </summary>
    public const string TwilioAccountSidKey = "SmsTwilioAccountSid";

    /// <summary>
    /// Server setting key of the delivery mode, "push" or "pull".
    /// </summary>
    public const string DeliveryModeKey = "SmsDeliveryMode";

    /// <summary>
    /// Server setting key of the poll interval in seconds, used in pull mode.
    /// </summary>
    public const string PollIntervalSecondsKey = "SmsPollIntervalSeconds";

    private static readonly List<string> Keys = [ProviderKey, DeliveryModeKey, PollIntervalSecondsKey, WebhookBaseUrlKey, TwilioAccountSidKey];

    /// <summary>
    /// Gets a description of where the Twilio auth token is read from, for the admin page.
    /// </summary>
    public string TwilioAuthTokenLocation => secrets.TwilioAuthTokenLocation;

    /// <summary>
    /// Read the stored connection configuration, with the auth token from the secrets. Missing values are null.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The configuration.</returns>
    public async Task<SmsConfig> GetConfigAsync(CancellationToken cancellationToken = default)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);
        var values = await context.ServerSettings.AsNoTracking()
            .Where(s => Keys.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, s => s.Value, cancellationToken);

        return new SmsConfig
        {
            Provider = Get(ProviderKey)?.ToLowerInvariant(),
            DeliveryMode = SmsConfig.ParseDeliveryMode(Get(DeliveryModeKey)),
            PollInterval = SmsConfig.ParsePollInterval(Get(PollIntervalSecondsKey)),
            WebhookBaseUrl = SmsConfig.ParseWebhookBaseUrl(Get(WebhookBaseUrlKey)),
            TwilioAccountSid = Get(TwilioAccountSidKey),
            TwilioAuthToken = secrets.GetTwilioAuthToken(),
        };

        string? Get(string key) => values.TryGetValue(key, out var value) && !string.IsNullOrWhiteSpace(value) ? value.Trim() : null;
    }

    /// <summary>
    /// Get the current connection.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The connection, or null when no complete provider connection is stored.</returns>
    public async Task<SmsConnection?> GetConnectionAsync(CancellationToken cancellationToken = default)
    {
        var config = await GetConfigAsync(cancellationToken);
        var provider = providerFactory.Create(config);
        return provider is null ? null : new SmsConnection(config, provider);
    }

    /// <summary>
    /// Check a configuration against the provider before saving it, by listing the account's numbers, which only
    /// succeeds with valid credentials.
    /// </summary>
    /// <param name="config">The configuration to check.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The number of phone numbers on the provider account.</returns>
    /// <exception cref="ArgumentException">Thrown when the configuration is incomplete.</exception>
    public async Task<int> VerifyAsync(SmsConfig config, CancellationToken cancellationToken = default)
    {
        var provider = providerFactory.Create(config) ?? throw new ArgumentException("The connection settings are incomplete.", nameof(config));
        return (await provider.ListPhoneNumbersAsync(cancellationToken)).Count;
    }

    /// <summary>
    /// Store a connection configuration, replacing the current one. The auth token is not stored; it stays in the secrets.
    /// </summary>
    /// <param name="config">The configuration.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>A task.</returns>
    public Task SaveAsync(SmsConfig config, CancellationToken cancellationToken = default) => WriteAsync(
        new Dictionary<string, string?>
        {
            [ProviderKey] = config.Provider,
            [DeliveryModeKey] = SmsConfig.FormatDeliveryMode(config.DeliveryMode),
            [PollIntervalSecondsKey] = ((int)SmsConfig.ClampPollInterval(config.PollInterval).TotalSeconds).ToString(System.Globalization.CultureInfo.InvariantCulture),
            [WebhookBaseUrlKey] = config.WebhookBaseUrl?.AbsoluteUri,
            [TwilioAccountSidKey] = config.TwilioAccountSid,
        },
        cancellationToken);

    /// <summary>
    /// Remove the stored connection. The auth token in the secrets is left alone. Numbers stay in the pool.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>A task.</returns>
    public Task ClearAsync(CancellationToken cancellationToken = default) =>
        WriteAsync(Keys.ToDictionary(key => key, _ => (string?)null), cancellationToken);

    /// <summary>
    /// Write setting values in one transaction; null clears a value.
    /// </summary>
    /// <param name="values">The values by key.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>A task.</returns>
    private async Task WriteAsync(Dictionary<string, string?> values, CancellationToken cancellationToken)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);
        var keys = values.Keys.ToList();
        var existing = await context.ServerSettings.Where(s => keys.Contains(s.Key)).ToDictionaryAsync(s => s.Key, cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;

        foreach (var (key, value) in values)
        {
            if (existing.TryGetValue(key, out var setting))
            {
                if (setting.Value != value)
                {
                    setting.Value = value;
                    setting.UpdatedAt = now;
                }
            }
            else if (value is not null)
            {
                context.ServerSettings.Add(new ServerSetting { Key = key, Value = value, CreatedAt = now, UpdatedAt = now });
            }
        }

        await context.SaveChangesAsync(cancellationToken);
    }
}
