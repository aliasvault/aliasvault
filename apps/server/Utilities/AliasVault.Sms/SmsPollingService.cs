//-----------------------------------------------------------------------
// <copyright file="SmsPollingService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

using AliasServerDb;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

/// <summary>
/// Pulls inbound messages from the provider's message log for servers that are not reachable from the internet
/// (pull mode), and stores them like webhook messages. Run on a timer by a single background worker.
/// </summary>
/// <param name="dbContextFactory">The database context factory.</param>
/// <param name="connections">The SMS provider connection.</param>
/// <param name="ingestService">The service that encrypts and stores messages.</param>
/// <param name="logger">The logger.</param>
public sealed class SmsPollingService(IAliasServerDbContextFactory dbContextFactory, SmsConnectionService connections, SmsIngestService ingestService, ILogger<SmsPollingService> logger)
{
    /// <summary>
    /// How far before the newest stored message of a number each poll reads back. Messages already stored are
    /// skipped by their provider ID, so the overlap only costs a little API traffic, and it covers messages the
    /// provider was still receiving at the previous poll and clock differences between this server and the provider.
    /// </summary>
    public static readonly TimeSpan Overlap = TimeSpan.FromMinutes(10);

    /// <summary>
    /// Poll the provider once for every assigned number, if a provider is connected in pull mode.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>Whether pull mode is active, the configured interval until the next poll, and the messages stored.</returns>
    public async Task<SmsPollResult> PollAsync(CancellationToken cancellationToken = default)
    {
        var connection = await connections.GetConnectionAsync(cancellationToken);
        if (connection is null || connection.Config.DeliveryMode != SmsDeliveryMode.Pull)
        {
            return new SmsPollResult(false, SmsConfig.DefaultPollInterval, 0);
        }

        var provider = connection.Provider;
        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);
        var numbers = await context.PhoneNumbers.AsNoTracking()
            .Where(p => p.State == PhoneNumberState.Assigned && p.VaultManifestId != null && p.AssignedAt != null && p.Provider == provider.Name)
            .Select(p => new
            {
                p.Id,
                p.Number,
                AssignedAt = p.AssignedAt!.Value,
                NewestStored = context.SmsMessages.Where(m => m.PhoneNumberId == p.Id).Max(m => (DateTime?)m.DateSystem),
            })
            .ToListAsync(cancellationToken);

        var stored = 0;
        foreach (var number in numbers)
        {
            // Never read back past the assignment, so a new holder of the number does not get a previous holder's messages.
            var since = number.NewestStored is DateTime newest && newest - Overlap > number.AssignedAt ? newest - Overlap : number.AssignedAt;

            try
            {
                foreach (var message in await provider.ListInboundMessagesAsync(number.Number, since, cancellationToken))
                {
                    if (await ingestService.IngestAsync(provider.Name, message, cancellationToken) == SmsIngestResult.Stored)
                    {
                        stored++;
                    }
                }
            }
            catch (HttpRequestException ex)
            {
                // One number failing (e.g. released at the provider) must not stop the others from being polled.
                logger.LogWarning(ex, "Polling SMS for phone number {PhoneNumberId} failed.", number.Id);
            }
        }

        return new SmsPollResult(true, connection.Config.PollInterval, stored);
    }
}
