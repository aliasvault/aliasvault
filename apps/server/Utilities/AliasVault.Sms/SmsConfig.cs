//-----------------------------------------------------------------------
// <copyright file="SmsConfig.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

/// <summary>
/// The SMS provider connection, which the admin sets up on the admin page and <see cref="SmsConnectionService"/> stores
/// in the server settings. SMS is off unless a provider and the public webhook base URL are both set.
/// </summary>
public sealed class SmsConfig
{
    /// <summary>
    /// Default time between polls in pull mode.
    /// </summary>
    public static readonly TimeSpan DefaultPollInterval = TimeSpan.FromSeconds(30);

    /// <summary>
    /// Shortest time between polls allowed, to stay well within provider API rate limits.
    /// </summary>
    public static readonly TimeSpan MinPollInterval = TimeSpan.FromSeconds(10);

    /// <summary>
    /// Longest time between polls allowed.
    /// </summary>
    public static readonly TimeSpan MaxPollInterval = TimeSpan.FromHours(1);

    /// <summary>
    /// Gets or sets the provider name, e.g. "twilio". Null or empty when SMS is not configured.
    /// </summary>
    public string? Provider { get; set; }

    /// <summary>
    /// Gets or sets how inbound messages reach this server.
    /// </summary>
    public SmsDeliveryMode DeliveryMode { get; set; } = SmsDeliveryMode.Push;

    /// <summary>
    /// Gets or sets the time between polls in pull mode.
    /// </summary>
    public TimeSpan PollInterval { get; set; } = DefaultPollInterval;

    /// <summary>
    /// Gets or sets the public base URL of the API as the provider reaches it, e.g. https://vault.example.com/api.
    /// The webhook URL is built from it both when registering the webhook and when verifying signatures, so the two
    /// always match regardless of reverse proxies in between.
    /// </summary>
    public Uri? WebhookBaseUrl { get; set; }

    /// <summary>
    /// Gets or sets the Twilio account SID.
    /// </summary>
    public string? TwilioAccountSid { get; set; }

    /// <summary>
    /// Gets or sets the Twilio auth token, which also signs Twilio's webhook requests.
    /// </summary>
    public string? TwilioAuthToken { get; set; }

    /// <summary>
    /// Gets a value indicating whether an SMS provider is configured. Push mode also needs the public URL the
    /// provider calls; pull mode does not.
    /// </summary>
    public bool IsEnabled => !string.IsNullOrWhiteSpace(Provider) && (DeliveryMode == SmsDeliveryMode.Pull || WebhookBaseUrl is not null);

    /// <summary>
    /// Parse a stored delivery mode. Anything other than "pull" is push, which is also what connections stored
    /// before pull mode existed use.
    /// </summary>
    /// <param name="value">The stored value.</param>
    /// <returns>The delivery mode.</returns>
    public static SmsDeliveryMode ParseDeliveryMode(string? value) =>
        string.Equals(value?.Trim(), "pull", StringComparison.OrdinalIgnoreCase) ? SmsDeliveryMode.Pull : SmsDeliveryMode.Push;

    /// <summary>
    /// Format a delivery mode for storage.
    /// </summary>
    /// <param name="mode">The delivery mode.</param>
    /// <returns>"push" or "pull".</returns>
    public static string FormatDeliveryMode(SmsDeliveryMode mode) => mode == SmsDeliveryMode.Pull ? "pull" : "push";

    /// <summary>
    /// Parse a stored poll interval in seconds, clamped to the allowed range.
    /// </summary>
    /// <param name="value">The stored value.</param>
    /// <returns>The poll interval; the default when the value is missing or not a number.</returns>
    public static TimeSpan ParsePollInterval(string? value) =>
        int.TryParse(value?.Trim(), out var seconds) ? ClampPollInterval(TimeSpan.FromSeconds(seconds)) : DefaultPollInterval;

    /// <summary>
    /// Clamp a poll interval to the allowed range.
    /// </summary>
    /// <param name="interval">The interval.</param>
    /// <returns>The interval, at least MinPollInterval and at most MaxPollInterval.</returns>
    public static TimeSpan ClampPollInterval(TimeSpan interval) =>
        interval < MinPollInterval ? MinPollInterval : interval > MaxPollInterval ? MaxPollInterval : interval;

    /// <summary>
    /// Parse the webhook base URL. Only an absolute http(s) URL without a query string or fragment is accepted,
    /// because the webhook path is appended to it.
    /// </summary>
    /// <param name="value">The configured value.</param>
    /// <returns>The base URL, or null when the value is missing or not usable.</returns>
    public static Uri? ParseWebhookBaseUrl(string? value)
    {
        if (!Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri))
        {
            return null;
        }

        var isHttp = uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp;
        return isHttp && string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment) ? uri : null;
    }

    /// <summary>
    /// Get the public webhook URL for a provider. This is the URL registered at the provider and the URL its signatures cover.
    /// </summary>
    /// <param name="providerName">The provider name.</param>
    /// <returns>The webhook URL.</returns>
    /// <exception cref="InvalidOperationException">Thrown when no webhook base URL is configured.</exception>
    public string GetWebhookUrl(string providerName)
    {
        if (WebhookBaseUrl is null)
        {
            throw new InvalidOperationException("No SMS webhook base URL is configured.");
        }

        return WebhookBaseUrl.AbsoluteUri.TrimEnd('/') + "/v2/SmsWebhook/" + providerName;
    }
}
