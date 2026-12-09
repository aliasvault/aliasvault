//-----------------------------------------------------------------------
// <copyright file="SmsWebhookController.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Controllers.V2.Sms;

using System.Text;
using AliasVault.Api.Filters;
using AliasVault.Sms;
using AliasVault.Sms.Providers;
using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

/// <summary>
/// Receives inbound SMS webhooks from the configured provider. Requests carry no user authentication; they are
/// accepted only with a valid provider signature over the configured public webhook URL.
/// </summary>
/// <param name="connections">The SMS provider connection set up on the admin page.</param>
/// <param name="ingestService">The SMS ingest service.</param>
/// <param name="logger">The logger.</param>
[Route("v{version:apiVersion}/[controller]")]
[ApiController]
[ApiVersion("2")]
[AllowAnonymous]
public class SmsWebhookController(SmsConnectionService connections, SmsIngestService ingestService, ILogger<SmsWebhookController> logger) : ControllerBase
{
    /// <summary>
    /// Largest webhook body accepted. A Twilio inbound message webhook is a few kilobytes at most.
    /// </summary>
    private const int MaxWebhookBodyBytes = 64 * 1024;

    /// <summary>
    /// Receive an inbound message webhook.
    /// </summary>
    /// <param name="provider">The provider name from the webhook URL, e.g. "twilio".</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The acknowledgement the provider expects, 403 for an invalid signature, or 404 for an unknown provider.</returns>
    [HttpPost("{provider}")]
    [RequestSizeLimit(MaxWebhookBodyBytes)]
    [DisableFormValueModelBinding]
    public async Task<IActionResult> Receive(string provider, CancellationToken cancellationToken)
    {
        var connection = await connections.GetConnectionAsync(cancellationToken);

        // In pull mode messages are read from the provider's log; there is no public URL to verify signatures against.
        if (connection is null || connection.Provider.Name != provider || connection.Config.DeliveryMode != SmsDeliveryMode.Push)
        {
            return NotFound();
        }

        var smsProvider = connection.Provider;

        using var reader = new StreamReader(Request.Body, Encoding.UTF8);
        var body = await reader.ReadToEndAsync(cancellationToken);
        var headers = Request.Headers.ToDictionary(h => h.Key, h => h.Value.ToString(), StringComparer.OrdinalIgnoreCase);

        // Verify against the configured public URL rather than the URL this request arrived on, which reverse proxies rewrite.
        var request = new SmsWebhookRequest(connection.Config.GetWebhookUrl(smsProvider.Name), Request.ContentType, body, headers);
        if (!smsProvider.IsAuthentic(request))
        {
            logger.LogWarning("Rejected SMS webhook for provider {Provider}: invalid signature.", smsProvider.Name);
            return StatusCode(StatusCodes.Status403Forbidden);
        }

        var message = smsProvider.ParseInboundMessage(request);
        if (message is not null)
        {
            var result = await ingestService.IngestAsync(smsProvider.Name, message, cancellationToken);
            logger.LogDebug("SMS webhook for provider {Provider} processed: {Result}.", smsProvider.Name, result);
        }

        // Acknowledge whatever the outcome, so the provider does not keep retrying a message that will never be accepted.
        return Content(smsProvider.AcknowledgeResponse.Body, smsProvider.AcknowledgeResponse.ContentType);
    }
}
