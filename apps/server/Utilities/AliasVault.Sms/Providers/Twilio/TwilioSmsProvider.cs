//-----------------------------------------------------------------------
// <copyright file="TwilioSmsProvider.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers.Twilio;

using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

/// <summary>
/// Twilio, using the account's own SID and auth token. Talks to the REST API directly rather than through the Twilio
/// SDK, as only a handful of calls are needed.
/// </summary>
/// <param name="httpClient">The HTTP client for the Twilio REST API.</param>
/// <param name="accountSid">The account SID.</param>
/// <param name="authToken">The auth token, which also signs webhook requests.</param>
public sealed class TwilioSmsProvider(HttpClient httpClient, string accountSid, string authToken) : ISmsProvider
{
    /// <summary>
    /// The provider name.
    /// </summary>
    public const string ProviderName = "twilio";

    /// <summary>
    /// The header Twilio puts its request signature in.
    /// </summary>
    public const string SignatureHeader = "X-Twilio-Signature";

    private const string ApiBaseUrl = "https://api.twilio.com";

    /// <summary>
    /// Messages requested per page when polling. Most polls only need the first page.
    /// </summary>
    private const int MessagePageSize = 50;

    /// <inheritdoc />
    public string Name => ProviderName;

    /// <inheritdoc />
    /// <remarks>An empty TwiML response: Twilio sends no reply to the sender.</remarks>
    public SmsWebhookResponse AcknowledgeResponse { get; } = new("text/xml", "<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response></Response>");

    /// <inheritdoc />
    public bool IsAuthentic(SmsWebhookRequest request)
    {
        if (!request.Headers.TryGetValue(SignatureHeader, out var signature) || string.IsNullOrWhiteSpace(signature))
        {
            return false;
        }

        var expected = ComputeSignature(authToken, request.SignedUrl, FormUrlEncoded.Parse(request.Body));
        return CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(signature.Trim()));
    }

    /// <inheritdoc />
    public InboundSms? ParseInboundMessage(SmsWebhookRequest request)
    {
        var fields = FormUrlEncoded.Parse(request.Body);

        // The signature already proves the account; checking the SID as well keeps a misconfigured webhook from another account out.
        if (FormUrlEncoded.Get(fields, "AccountSid") != accountSid)
        {
            return null;
        }

        var messageSid = FormUrlEncoded.Get(fields, "MessageSid");
        var to = FormUrlEncoded.Get(fields, "To");
        var from = FormUrlEncoded.Get(fields, "From");
        if (string.IsNullOrWhiteSpace(messageSid) || string.IsNullOrWhiteSpace(to) || string.IsNullOrWhiteSpace(from))
        {
            return null;
        }

        return new InboundSms(messageSid, to, from, FormUrlEncoded.Get(fields, "Body") ?? string.Empty);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<ProviderPhoneNumber>> ListPhoneNumbersAsync(CancellationToken cancellationToken)
    {
        var numbers = new List<ProviderPhoneNumber>();
        string? path = $"/2010-04-01/Accounts/{Uri.EscapeDataString(accountSid)}/IncomingPhoneNumbers.json?PageSize=1000";

        while (!string.IsNullOrEmpty(path))
        {
            using var request = CreateRequest(HttpMethod.Get, path);
            using var response = await httpClient.SendAsync(request, cancellationToken);
            response.EnsureSuccessStatusCode();

            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            if (!document.RootElement.TryGetProperty("incoming_phone_numbers", out var page) || page.ValueKind != JsonValueKind.Array)
            {
                throw new JsonException("Twilio returned a phone number list without incoming_phone_numbers.");
            }

            foreach (var number in page.EnumerateArray())
            {
                var sid = GetString(number, "sid");
                var phoneNumber = GetString(number, "phone_number");
                if (sid is not null && PhoneNumberFormat.TryNormalize(phoneNumber, out var normalized))
                {
                    numbers.Add(new ProviderPhoneNumber(sid, normalized));
                }
            }

            path = document.RootElement.TryGetProperty("next_page_uri", out var next) && next.ValueKind == JsonValueKind.String ? next.GetString() : null;
        }

        return numbers;
    }

    /// <inheritdoc />
    /// <remarks>
    /// When sms_application_sid is set, Twilio ignores the number's own SmsUrl and uses that application's. Numbers
    /// in a Messaging Service are routed by the service in the same way, so both are reported as a conflict.
    /// </remarks>
    public async Task<InboundRouting> GetInboundRoutingAsync(string providerNumberId, CancellationToken cancellationToken)
    {
        using var request = CreateRequest(HttpMethod.Get, NumberPath(providerNumberId));
        using var response = await httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();

        using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        var smsUrl = GetString(document.RootElement, "sms_url");
        var applicationSid = GetString(document.RootElement, "sms_application_sid");
        var conflict = string.IsNullOrWhiteSpace(applicationSid)
            ? null
            : $"Twilio routes this number's messages through {applicationSid} (a Messaging Service or TwiML app). Remove the number from it in the Twilio console first.";

        return new InboundRouting(string.IsNullOrWhiteSpace(smsUrl) ? null : smsUrl, conflict);
    }

    /// <inheritdoc />
    /// <remarks>An empty SmsUrl clears the webhook, including the demo auto-reply Twilio sets on numbers bought in its console.</remarks>
    public async Task ConfigureInboundWebhookAsync(string providerNumberId, string? webhookUrl, CancellationToken cancellationToken)
    {
        using var request = CreateRequest(HttpMethod.Post, NumberPath(providerNumberId));
        request.Content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["SmsUrl"] = webhookUrl ?? string.Empty,
            ["SmsMethod"] = "POST",
        });

        using var response = await httpClient.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
    }

    /// <inheritdoc />
    /// <remarks>
    /// Reads the account's message log filtered on the receiving number. Twilio lists the newest messages first, so
    /// paging stops at the first page that reaches back past the cutoff. The cutoff is compared with date_created,
    /// when Twilio received the message; date_sent is when it called the webhook, which may not be set without one.
    /// </remarks>
    public async Task<IReadOnlyList<InboundSms>> ListInboundMessagesAsync(string number, DateTime sinceUtc, CancellationToken cancellationToken)
    {
        var messages = new List<InboundSms>();
        string? path = $"/2010-04-01/Accounts/{Uri.EscapeDataString(accountSid)}/Messages.json?To={Uri.EscapeDataString(number)}&PageSize={MessagePageSize}";

        while (!string.IsNullOrEmpty(path))
        {
            using var request = CreateRequest(HttpMethod.Get, path);
            using var response = await httpClient.SendAsync(request, cancellationToken);
            response.EnsureSuccessStatusCode();

            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            if (!document.RootElement.TryGetProperty("messages", out var page) || page.ValueKind != JsonValueKind.Array)
            {
                throw new JsonException("Twilio returned a message list without messages.");
            }

            var reachedCutoff = false;
            foreach (var message in page.EnumerateArray())
            {
                if (ParseDate(GetString(message, "date_created")) is not DateTime receivedAt)
                {
                    continue;
                }

                if (receivedAt < sinceUtc)
                {
                    reachedCutoff = true;
                    continue;
                }

                // Outbound messages and messages Twilio is still receiving are skipped; the latter come in on a later poll.
                if (GetString(message, "direction") != "inbound" || GetString(message, "status") != "received")
                {
                    continue;
                }

                var sid = GetString(message, "sid");
                var to = GetString(message, "to");
                var from = GetString(message, "from");
                if (!string.IsNullOrWhiteSpace(sid) && !string.IsNullOrWhiteSpace(to) && !string.IsNullOrWhiteSpace(from))
                {
                    messages.Add(new InboundSms(sid, to, from, GetString(message, "body") ?? string.Empty, receivedAt));
                }
            }

            path = !reachedCutoff && document.RootElement.TryGetProperty("next_page_uri", out var next) && next.ValueKind == JsonValueKind.String ? next.GetString() : null;
        }

        return messages;
    }

    /// <summary>
    /// Compute Twilio's request signature: the URL followed by every POST field name and value, sorted by name
    /// (ordinal), signed with HMAC-SHA1 under the auth token and Base64-encoded.
    /// See https://www.twilio.com/docs/usage/security#validating-requests.
    /// </summary>
    /// <param name="authToken">The auth token.</param>
    /// <param name="url">The full webhook URL as registered at Twilio.</param>
    /// <param name="fields">The decoded POST fields.</param>
    /// <returns>The Base64 signature.</returns>
    internal static string ComputeSignature(string authToken, string url, IEnumerable<KeyValuePair<string, string>> fields)
    {
        var data = new StringBuilder(url);
        foreach (var field in fields.OrderBy(f => f.Key, StringComparer.Ordinal).ThenBy(f => f.Value, StringComparer.Ordinal))
        {
            data.Append(field.Key).Append(field.Value);
        }

        // HMAC-SHA1 is what Twilio signs with; it is not a choice made here.
#pragma warning disable CA5350
        var hash = HMACSHA1.HashData(Encoding.UTF8.GetBytes(authToken), Encoding.UTF8.GetBytes(data.ToString()));
#pragma warning restore CA5350
        return Convert.ToBase64String(hash);
    }

    /// <summary>
    /// Parse a Twilio timestamp, which is in RFC 2822 format, e.g. "Fri, 24 May 2019 17:18:28 +0000".
    /// </summary>
    /// <param name="value">The timestamp.</param>
    /// <returns>The time in UTC, or null when it is missing or not parseable.</returns>
    internal static DateTime? ParseDate(string? value) =>
        DateTimeOffset.TryParseExact(value, "ddd, dd MMM yyyy HH:mm:ss zzz", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed)
            ? parsed.UtcDateTime
            : null;

    private static string? GetString(JsonElement element, string propertyName) =>
        element.TryGetProperty(propertyName, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private string NumberPath(string providerNumberId) =>
        $"/2010-04-01/Accounts/{Uri.EscapeDataString(accountSid)}/IncomingPhoneNumbers/{Uri.EscapeDataString(providerNumberId)}.json";

    private HttpRequestMessage CreateRequest(HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, new Uri(new Uri(ApiBaseUrl), path));
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes($"{accountSid}:{authToken}")));
        return request;
    }
}
