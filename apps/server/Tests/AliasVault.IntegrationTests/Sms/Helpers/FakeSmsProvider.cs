//-----------------------------------------------------------------------
// <copyright file="FakeSmsProvider.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.Sms.Helpers;

using AliasVault.Sms.Providers;

/// <summary>
/// An in-memory SMS provider that records the calls made to it.
/// </summary>
public sealed class FakeSmsProvider : ISmsProvider
{
    /// <summary>
    /// The provider name.
    /// </summary>
    public const string ProviderName = "fake";

    /// <inheritdoc />
    public string Name => ProviderName;

    /// <inheritdoc />
    public SmsWebhookResponse AcknowledgeResponse { get; } = new("text/plain", "ok");

    /// <summary>
    /// Gets the numbers the fake provider account holds.
    /// </summary>
    public List<ProviderPhoneNumber> Numbers { get; } = [];

    /// <summary>
    /// Gets the webhook configurations made, as (provider number id, webhook url).
    /// </summary>
    public List<(string ProviderNumberId, string? WebhookUrl)> ConfiguredWebhooks { get; } = [];

    /// <summary>
    /// Gets the messages in the fake provider's message log, read when polling.
    /// </summary>
    public List<InboundSms> MessageLog { get; } = [];

    /// <summary>
    /// Gets the polls made, as (number, since).
    /// </summary>
    public List<(string Number, DateTime Since)> Polls { get; } = [];

    /// <summary>
    /// Gets or sets the routing the provider reports for every number.
    /// </summary>
    public InboundRouting Routing { get; set; } = new(null, null);

    /// <summary>
    /// Gets or sets an action run while a webhook is being configured, to simulate a concurrent change.
    /// </summary>
    public Func<Task>? OnConfigureWebhook { get; set; }

    /// <inheritdoc />
    public bool IsAuthentic(SmsWebhookRequest request) => true;

    /// <inheritdoc />
    public InboundSms? ParseInboundMessage(SmsWebhookRequest request) => null;

    /// <inheritdoc />
    public Task<IReadOnlyList<ProviderPhoneNumber>> ListPhoneNumbersAsync(CancellationToken cancellationToken) => Task.FromResult<IReadOnlyList<ProviderPhoneNumber>>(Numbers);

    /// <inheritdoc />
    public Task<InboundRouting> GetInboundRoutingAsync(string providerNumberId, CancellationToken cancellationToken) => Task.FromResult(Routing);

    /// <inheritdoc />
    public async Task ConfigureInboundWebhookAsync(string providerNumberId, string? webhookUrl, CancellationToken cancellationToken)
    {
        ConfiguredWebhooks.Add((providerNumberId, webhookUrl));
        if (OnConfigureWebhook is not null)
        {
            await OnConfigureWebhook();
        }
    }

    /// <inheritdoc />
    public Task<IReadOnlyList<InboundSms>> ListInboundMessagesAsync(string number, DateTime sinceUtc, CancellationToken cancellationToken)
    {
        Polls.Add((number, sinceUtc));
        return Task.FromResult<IReadOnlyList<InboundSms>>(MessageLog.Where(m => m.To == number && m.ReceivedAt >= sinceUtc).ToList());
    }
}
