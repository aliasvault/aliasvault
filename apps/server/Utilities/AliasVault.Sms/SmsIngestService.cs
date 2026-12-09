//-----------------------------------------------------------------------
// <copyright file="SmsIngestService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

using AliasServerDb;
using AliasVault.Cryptography;
using AliasVault.Sms.Providers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Npgsql;

/// <summary>
/// Stores inbound SMS messages for the vault their number is assigned to, encrypted on arrival. The SMS counterpart
/// of the SMTP service's DatabaseMessageStore.
/// </summary>
/// <param name="dbContextFactory">The database context factory.</param>
/// <param name="timeProvider">The time provider.</param>
/// <param name="logger">The logger.</param>
public sealed class SmsIngestService(IAliasServerDbContextFactory dbContextFactory, TimeProvider timeProvider, ILogger<SmsIngestService> logger)
{
    /// <summary>
    /// Longest message body stored, in characters. A concatenated SMS is at most 1600 characters at Twilio; anything
    /// longer is cut off rather than rejected.
    /// </summary>
    public const int MaxBodyLength = 4096;

    /// <summary>
    /// Longest sender stored, in characters. Senders are phone numbers or short alphanumeric sender IDs.
    /// </summary>
    public const int MaxFromLength = 64;

    /// <summary>
    /// Encrypt and store an inbound message for the vault its number is assigned to.
    /// </summary>
    /// <param name="providerName">The provider the message came in through.</param>
    /// <param name="message">The parsed message, from an authenticated webhook.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The outcome.</returns>
    public async Task<SmsIngestResult> IngestAsync(string providerName, InboundSms message, CancellationToken cancellationToken = default)
    {
        if (!PhoneNumberFormat.TryNormalize(message.To, out var to))
        {
            logger.LogInformation("Rejected SMS: receiving number is not a valid E.164 number.");
            return SmsIngestResult.UnknownNumber;
        }

        await using var context = await dbContextFactory.CreateDbContextAsync(cancellationToken);

        var number = await context.PhoneNumbers.AsNoTracking().FirstOrDefaultAsync(p => p.Number == to && p.Provider == providerName, cancellationToken);
        if (number is null)
        {
            logger.LogInformation("Rejected SMS for {To}: number is not in the pool.", to);
            return SmsIngestResult.UnknownNumber;
        }

        if (number.State != PhoneNumberState.Assigned || number.VaultManifestId is not Guid manifestId)
        {
            logger.LogInformation("Rejected SMS for phone number {PhoneNumberId}: number is not assigned.", number.Id);
            return SmsIngestResult.NotAssigned;
        }

        // A polled message carries when it arrived; one from before the current assignment belonged to a previous holder of the number.
        if (message.ReceivedAt is DateTime receivedAt && number.AssignedAt is DateTime assignedAt && receivedAt < assignedAt)
        {
            logger.LogInformation("Rejected SMS for phone number {PhoneNumberId}: it arrived before the number was assigned.", number.Id);
            return SmsIngestResult.NotAssigned;
        }

        if (await context.SmsMessages.AnyAsync(m => m.Provider == providerName && m.ProviderMessageId == message.ProviderMessageId, cancellationToken))
        {
            return SmsIngestResult.Duplicate;
        }

        var deliveryKeys = await context.VaultManifestDeliveryKeys.Where(k => k.VaultManifestId == manifestId && k.IsPrimary).ToListAsync(cancellationToken);
        if (deliveryKeys.Count == 0)
        {
            logger.LogWarning("Rejected SMS for phone number {PhoneNumberId}: vault {ManifestId} has no primary delivery key.", number.Id, manifestId);
            return SmsIngestResult.NoDeliveryKey;
        }

        var sms = new SmsMessage
        {
            PhoneNumberId = number.Id,
            From = Truncate(message.From.Trim(), MaxFromLength),
            Body = Truncate(message.Body, MaxBodyLength),
            Provider = providerName,
            ProviderMessageId = message.ProviderMessageId,
            DateSystem = timeProvider.GetUtcNow().UtcDateTime,
        };

        context.SmsMessages.Add(SmsEncryption.EncryptSms(sms, deliveryKeys));

        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // A concurrent retry of the same webhook stored it first.
            return SmsIngestResult.Duplicate;
        }

        logger.LogDebug("SMS for phone number {PhoneNumberId} saved with ID {SmsId}.", number.Id, sms.Id);
        return SmsIngestResult.Stored;
    }

    /// <summary>
    /// Cut a string to at most maxLength UTF-16 code units, without splitting a surrogate pair (e.g. an emoji).
    /// </summary>
    /// <param name="value">The string.</param>
    /// <param name="maxLength">The maximum length.</param>
    /// <returns>The string, cut off when it was longer.</returns>
    internal static string Truncate(string value, int maxLength)
    {
        if (value.Length <= maxLength)
        {
            return value;
        }

        var length = char.IsHighSurrogate(value[maxLength - 1]) ? maxLength - 1 : maxLength;
        return value[..length];
    }
}
