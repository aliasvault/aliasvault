//-----------------------------------------------------------------------
// <copyright file="ISmsProvider.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// An SMS provider the admin connects their own account at. Implementations verify and parse the provider's
/// inbound webhooks and manage the provider-side configuration of the numbers in the pool.
/// </summary>
public interface ISmsProvider
{
    /// <summary>
    /// Gets the provider name used in configuration, webhook URLs and stored rows, e.g. "twilio".
    /// </summary>
    string Name { get; }

    /// <summary>
    /// Gets the response the provider expects when a webhook was handled, whatever the outcome for the message.
    /// </summary>
    SmsWebhookResponse AcknowledgeResponse { get; }

    /// <summary>
    /// Check that a webhook request was sent by the provider for this account.
    /// </summary>
    /// <param name="request">The raw webhook request.</param>
    /// <returns>True when the request's signature is valid.</returns>
    bool IsAuthentic(SmsWebhookRequest request);

    /// <summary>
    /// Parse an inbound message from an authentic webhook request.
    /// </summary>
    /// <param name="request">The raw webhook request, already checked with <see cref="IsAuthentic"/>.</param>
    /// <returns>The message, or null when the request does not carry an inbound message for this account.</returns>
    InboundSms? ParseInboundMessage(SmsWebhookRequest request);

    /// <summary>
    /// List the phone numbers provisioned on the provider account.
    /// </summary>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The numbers.</returns>
    Task<IReadOnlyList<ProviderPhoneNumber>> ListPhoneNumbersAsync(CancellationToken cancellationToken);

    /// <summary>
    /// Read how the provider currently routes a number's inbound messages, so assigning it does not silently take
    /// over a number another application uses, or set a webhook the provider would ignore.
    /// </summary>
    /// <param name="providerNumberId">The provider's identifier for the number.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The current routing.</returns>
    Task<InboundRouting> GetInboundRoutingAsync(string providerNumberId, CancellationToken cancellationToken);

    /// <summary>
    /// Point a number's inbound message webhook at this server, or clear it.
    /// </summary>
    /// <param name="providerNumberId">The provider's identifier for the number.</param>
    /// <param name="webhookUrl">
    /// The public webhook URL, or null to clear the webhook when messages are polled instead, so the provider does
    /// not call anything (or send its default auto-reply) when a message comes in.
    /// </param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>A task.</returns>
    Task ConfigureInboundWebhookAsync(string providerNumberId, string? webhookUrl, CancellationToken cancellationToken);

    /// <summary>
    /// List the messages a number received at or after a point in time, for servers that poll the provider instead
    /// of receiving webhooks. Messages the provider is still receiving are left out; a later poll picks them up.
    /// </summary>
    /// <param name="number">The receiving number, in E.164 format.</param>
    /// <param name="sinceUtc">Only messages the provider received at or after this time (UTC) are returned.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The messages, in no particular order.</returns>
    Task<IReadOnlyList<InboundSms>> ListInboundMessagesAsync(string number, DateTime sinceUtc, CancellationToken cancellationToken);
}
