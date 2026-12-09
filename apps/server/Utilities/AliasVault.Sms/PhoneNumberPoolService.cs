//-----------------------------------------------------------------------
// <copyright file="PhoneNumberPoolService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

using AliasServerDb;
using AliasVault.Sms.Providers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

/// <summary>
/// Manages the pool of phone numbers: importing them from the provider account and assigning them to users.
/// Importing only reads from the provider. A number's webhook is pointed at this server when it is assigned, so
/// numbers on the same provider account that are used for something else are never touched.
/// </summary>
/// <param name="dbContextFactory">The database context factory.</param>
/// <param name="connections">The SMS provider connection.</param>
/// <param name="timeProvider">The time provider.</param>
/// <param name="logger">The logger.</param>
public sealed class PhoneNumberPoolService(IAliasServerDbContextFactory dbContextFactory, SmsConnectionService connections, TimeProvider timeProvider, ILogger<PhoneNumberPoolService> logger)
{
    /// <summary>
    /// Determine whether a number in this state can be assigned or disabled. A number whose vault was
    /// deleted keeps the Assigned state with no vault (the foreign key only clears the vault), and counts as available
    /// until the orphaned SMS cleanup task resets it.
    /// </summary>
    /// <param name="state">The stored state.</param>
    /// <param name="vaultManifestId">The vault the number is assigned to.</param>
    /// <returns>True when the number is available.</returns>
    public static bool IsAvailable(PhoneNumberState state, Guid? vaultManifestId) =>
        state == PhoneNumberState.Available || (state == PhoneNumberState.Assigned && vaultManifestId == null);

    /// <summary>
    /// Add the provider account's numbers that are not in the pool yet, as available.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The number of numbers added.</returns>
    /// <exception cref="InvalidOperationException">Thrown when no SMS provider is connected.</exception>
    public async Task<int> ImportFromProviderAsync(CancellationToken cancellationToken = default)
    {
        var connection = await connections.GetConnectionAsync(cancellationToken) ?? throw new InvalidOperationException("No SMS provider is connected.");
        var provider = connection.Provider;
        var providerNumbers = await provider.ListPhoneNumbersAsync(cancellationToken);

        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);
        var numbers = providerNumbers.Select(n => n.Number).ToList();
        var existing = await context.PhoneNumbers.Where(p => numbers.Contains(p.Number)).ToDictionaryAsync(p => p.Number, cancellationToken);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var added = 0;
        foreach (var providerNumber in providerNumbers)
        {
            if (existing.TryGetValue(providerNumber.Number, out var row))
            {
                if (row.Provider != provider.Name)
                {
                    logger.LogWarning("Phone number {Number} is already in the pool for provider {Provider}; skipping.", providerNumber.Number, row.Provider);
                    continue;
                }

                if (row.ProviderNumberId != providerNumber.ProviderNumberId)
                {
                    row.ProviderNumberId = providerNumber.ProviderNumberId;
                    row.UpdatedAt = now;
                }

                continue;
            }

            context.PhoneNumbers.Add(new PhoneNumber
            {
                Id = Guid.NewGuid(),
                Number = providerNumber.Number,
                Provider = provider.Name,
                ProviderNumberId = providerNumber.ProviderNumberId,
                State = PhoneNumberState.Available,
                CreatedAt = now,
                UpdatedAt = now,
            });
            added++;
        }

        await context.SaveChangesAsync(cancellationToken);
        return added;
    }

    /// <summary>
    /// Assign an available number to a user's personal vault. See <see cref="AssignToVaultAsync"/>.
    /// </summary>
    /// <param name="phoneNumberId">The number to assign.</param>
    /// <param name="userId">The user to assign it to.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The outcome.</returns>
    public async Task<PhoneNumberAssignResult> AssignToUserAsync(Guid phoneNumberId, string userId, CancellationToken cancellationToken = default)
    {
        Guid? personalManifestId;
        await using (var context = await dbContextFactory.CreateDbContextAsync(cancellationToken))
        {
            var personalGroupId = await context.AliasVaultUsers.Where(u => u.Id == userId).Select(u => (Guid?)u.PersonalGroupId).FirstOrDefaultAsync(cancellationToken);
            personalManifestId = personalGroupId is null
                ? null
                : await context.VaultManifests.Where(m => m.OwnerGroupId == personalGroupId).Select(m => (Guid?)m.ManifestId).FirstOrDefaultAsync(cancellationToken);
        }

        if (personalManifestId is not Guid manifestId)
        {
            return PhoneNumberAssignResult.UserNotFound;
        }

        var result = await AssignToVaultAsync(phoneNumberId, manifestId, cancellationToken);
        if (result == PhoneNumberAssignResult.Assigned)
        {
            logger.LogInformation("Phone number {PhoneNumberId} assigned to the personal vault of user {UserId}.", phoneNumberId, userId);
        }

        return result;
    }

    /// <summary>
    /// Assign an available number to a vault and route its messages to this server: its webhook is pointed here in
    /// push mode and cleared in pull mode. The vault is a user's personal vault, or a shared vault, whose members all
    /// read the number's messages, the same way they read mail to the shared vault's email aliases.
    /// </summary>
    /// <param name="phoneNumberId">The number to assign.</param>
    /// <param name="vaultManifestId">The vault to assign it to.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The outcome.</returns>
    public async Task<PhoneNumberAssignResult> AssignToVaultAsync(Guid phoneNumberId, Guid vaultManifestId, CancellationToken cancellationToken = default)
    {
        var connection = await connections.GetConnectionAsync(cancellationToken);
        if (connection is null)
        {
            return PhoneNumberAssignResult.NotConnected;
        }

        var provider = connection.Provider;
        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);

        var number = await context.PhoneNumbers.AsNoTracking().FirstOrDefaultAsync(p => p.Id == phoneNumberId, cancellationToken);
        if (number is null)
        {
            return PhoneNumberAssignResult.NumberNotFound;
        }

        if (number.Provider != provider.Name || string.IsNullOrEmpty(number.ProviderNumberId))
        {
            return PhoneNumberAssignResult.ProviderMismatch;
        }

        if (!await context.VaultManifests.AnyAsync(m => m.ManifestId == vaultManifestId, cancellationToken))
        {
            return PhoneNumberAssignResult.VaultNotFound;
        }

        if (number.State == PhoneNumberState.Assigned && number.VaultManifestId == vaultManifestId)
        {
            return PhoneNumberAssignResult.Assigned;
        }

        if (!IsAvailable(number.State, number.VaultManifestId))
        {
            return PhoneNumberAssignResult.NumberNotAvailable;
        }

        // Configure the provider before claiming the number: if that fails, the number stays available. If another
        // admin claims it in between, the routing already points here and nothing is lost.
        if (!await RouteToServerAsync(connection, number.Id, number.ProviderNumberId, cancellationToken))
        {
            return PhoneNumberAssignResult.RoutedElsewhere;
        }

        // Claim the number only if it is still available, so two concurrent assignments cannot both succeed.
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var claimed = await context.PhoneNumbers
            .Where(p => p.Id == phoneNumberId && (p.State == PhoneNumberState.Available || (p.State == PhoneNumberState.Assigned && p.VaultManifestId == null)))
            .ExecuteUpdateAsync(
                s => s.SetProperty(p => p.State, PhoneNumberState.Assigned)
                    .SetProperty(p => p.VaultManifestId, (Guid?)vaultManifestId)
                    .SetProperty(p => p.AssignedAt, now)
                    .SetProperty(p => p.UpdatedAt, now),
                cancellationToken);
        if (claimed == 0)
        {
            return PhoneNumberAssignResult.NumberNotAvailable;
        }

        logger.LogInformation("Phone number {PhoneNumberId} assigned to vault {ManifestId}.", number.Id, vaultManifestId);
        return PhoneNumberAssignResult.Assigned;
    }

    /// <summary>
    /// Take an available number out of service, or put a disabled number back in the pool. Assigned numbers are
    /// released first, so disabling never cuts off a user without that being explicit.
    /// </summary>
    /// <param name="phoneNumberId">The number.</param>
    /// <param name="disabled">True to disable an available number, false to make a disabled number available again.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>True when the state changed.</returns>
    public async Task<bool> SetDisabledAsync(Guid phoneNumberId, bool disabled, CancellationToken cancellationToken = default)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var numbers = context.PhoneNumbers.Where(p => p.Id == phoneNumberId);
        var changed = disabled
            ? await numbers
                .Where(p => p.State == PhoneNumberState.Available || (p.State == PhoneNumberState.Assigned && p.VaultManifestId == null))
                .ExecuteUpdateAsync(
                    s => s.SetProperty(p => p.State, PhoneNumberState.Disabled)
                        .SetProperty(p => p.VaultManifestId, (Guid?)null)
                        .SetProperty(p => p.AssignedAt, (DateTime?)null)
                        .SetProperty(p => p.UpdatedAt, now),
                    cancellationToken)
            : await numbers
                .Where(p => p.State == PhoneNumberState.Disabled)
                .ExecuteUpdateAsync(
                    s => s.SetProperty(p => p.State, PhoneNumberState.Available)
                        .SetProperty(p => p.UpdatedAt, now),
                    cancellationToken);

        return changed == 1;
    }

    /// <summary>
    /// Return an assigned number to the pool. Messages already received stay readable for the vault they were encrypted for.
    /// </summary>
    /// <param name="phoneNumberId">The number to release.</param>
    /// <param name="expectedVaultManifestId">
    /// The vault the caller saw the number assigned to. The number is only released while it is still assigned to that
    /// vault, so a stale view never cuts off a user the number was reassigned to in the meantime.
    /// </param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>True when the number was released.</returns>
    public async Task<bool> ReleaseAsync(Guid phoneNumberId, Guid? expectedVaultManifestId, CancellationToken cancellationToken = default)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var released = await context.PhoneNumbers
            .Where(p => p.Id == phoneNumberId && p.State == PhoneNumberState.Assigned && p.VaultManifestId == expectedVaultManifestId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(p => p.State, PhoneNumberState.Available)
                    .SetProperty(p => p.VaultManifestId, (Guid?)null)
                    .SetProperty(p => p.AssignedAt, (DateTime?)null)
                    .SetProperty(p => p.UpdatedAt, now),
                cancellationToken);

        return released == 1;
    }

    /// <summary>
    /// Point the provider routing of every assigned number at this server again, for the current delivery mode. Run
    /// after the connection changes: switching between push and pull, or changing the public URL, would otherwise
    /// leave assigned numbers routed the old way.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The number of assigned numbers updated, and those that could not be (routed elsewhere or failed).</returns>
    /// <exception cref="InvalidOperationException">Thrown when no SMS provider is connected.</exception>
    public async Task<(int Updated, int Failed)> ReapplyRoutingAsync(CancellationToken cancellationToken = default)
    {
        var connection = await connections.GetConnectionAsync(cancellationToken) ?? throw new InvalidOperationException("No SMS provider is connected.");
        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);
        var assigned = await context.PhoneNumbers.AsNoTracking()
            .Where(p => p.State == PhoneNumberState.Assigned && p.VaultManifestId != null && p.Provider == connection.Provider.Name && p.ProviderNumberId != null)
            .Select(p => new { p.Id, p.ProviderNumberId })
            .ToListAsync(cancellationToken);

        int updated = 0, failed = 0;
        foreach (var number in assigned)
        {
            try
            {
                if (await RouteToServerAsync(connection, number.Id, number.ProviderNumberId!, cancellationToken))
                {
                    updated++;
                }
                else
                {
                    failed++;
                }
            }
            catch (HttpRequestException ex)
            {
                logger.LogWarning(ex, "Phone number {PhoneNumberId}: could not update its routing at the provider.", number.Id);
                failed++;
            }
        }

        return (updated, failed);
    }

    /// <summary>
    /// Describe a webhook URL for the log by its host and path only, leaving out credentials and query strings.
    /// </summary>
    /// <param name="webhookUrl">The webhook URL.</param>
    /// <returns>The host and path.</returns>
    private static string DescribeWebhook(string webhookUrl) =>
        Uri.TryCreate(webhookUrl, UriKind.Absolute, out var uri) ? uri.Host + uri.AbsolutePath : "an unparseable URL";

    /// <summary>
    /// Route a number's inbound messages to this server. In push mode its webhook is pointed here, after checking the
    /// provider would not ignore it: a webhook the provider ignores would leave the number assigned without receiving
    /// anything. In pull mode its webhook is cleared, because the poller reads the provider's message log, which has
    /// every message whatever the routing; clearing it stops the provider's default auto-reply to senders.
    /// </summary>
    /// <param name="connection">The provider connection.</param>
    /// <param name="phoneNumberId">The number's pool ID, for logging.</param>
    /// <param name="providerNumberId">The provider's identifier for the number.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>False when the provider routes the number's messages elsewhere and the webhook was not set.</returns>
    private async Task<bool> RouteToServerAsync(SmsConnection connection, Guid phoneNumberId, string providerNumberId, CancellationToken cancellationToken)
    {
        var provider = connection.Provider;
        if (connection.Config.DeliveryMode == SmsDeliveryMode.Pull)
        {
            await provider.ConfigureInboundWebhookAsync(providerNumberId, null, cancellationToken);
            return true;
        }

        var webhookUrl = connection.Config.GetWebhookUrl(provider.Name);
        var routing = await provider.GetInboundRoutingAsync(providerNumberId, cancellationToken);
        if (routing.Conflict is not null)
        {
            logger.LogWarning("Phone number {PhoneNumberId} not routed to this server: {Conflict}", phoneNumberId, routing.Conflict);
            return false;
        }

        if (routing.WebhookUrl is not null && routing.WebhookUrl != webhookUrl)
        {
            logger.LogInformation("Phone number {PhoneNumberId}: replacing the SMS webhook that pointed at {PreviousWebhook}.", phoneNumberId, DescribeWebhook(routing.WebhookUrl));
        }

        await provider.ConfigureInboundWebhookAsync(providerNumberId, webhookUrl, cancellationToken);
        return true;
    }
}
