//-----------------------------------------------------------------------
// <copyright file="TwilioSmsProviderTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Sms;

using AliasVault.Sms.Providers;
using AliasVault.Sms.Providers.Twilio;

/// <summary>
/// Tests for the Twilio webhook signature check and inbound message parsing.
/// </summary>
public class TwilioSmsProviderTests
{
    private const string AccountSid = "AC00000000000000000000000000000000";
    private const string AuthToken = "test-auth-token";
    private const string WebhookUrl = "https://vault.example.com/api/v2/SmsWebhook/twilio";

    /// <summary>
    /// The signature matches the worked example in Twilio's documentation
    /// (https://www.twilio.com/docs/usage/security#validating-requests).
    /// </summary>
    [Test]
    public void ComputeSignatureMatchesTwilioDocumentedExample()
    {
        var fields = new List<KeyValuePair<string, string>>
        {
            new("Digits", "1234"),
            new("To", "+18005551212"),
            new("From", "+14158675310"),
            new("Caller", "+14158675310"),
            new("CallSid", "CA1234567890ABCDE"),
        };

        var signature = TwilioSmsProvider.ComputeSignature("12345", "https://example.com/myapp.php?foo=1&bar=2", fields);

        Assert.That(signature, Is.EqualTo("L/OH5YylLD5NRKLltdqwSvS0BnU="));
    }

    /// <summary>
    /// A correctly signed form-encoded request is accepted, including URL-encoded values.
    /// </summary>
    [Test]
    public void IsAuthenticAcceptsValidSignature()
    {
        var provider = CreateProvider();
        var request = CreateSignedRequest(InboundBody());

        Assert.That(provider.IsAuthentic(request), Is.True);
    }

    /// <summary>
    /// A request whose body was changed after signing is rejected.
    /// </summary>
    [Test]
    public void IsAuthenticRejectsTamperedBody()
    {
        var provider = CreateProvider();
        var signed = CreateSignedRequest(InboundBody());
        var tampered = signed with { Body = signed.Body.Replace("Your%20code%20is%20123456", "Your%20code%20is%20999999", StringComparison.Ordinal) };

        Assert.That(provider.IsAuthentic(tampered), Is.False);
    }

    /// <summary>
    /// A request signed for another URL is rejected.
    /// </summary>
    [Test]
    public void IsAuthenticRejectsOtherUrl()
    {
        var provider = CreateProvider();
        var signed = CreateSignedRequest(InboundBody());
        var otherUrl = signed with { SignedUrl = "https://attacker.example.com/v2/SmsWebhook/twilio" };

        Assert.That(provider.IsAuthentic(otherUrl), Is.False);
    }

    /// <summary>
    /// A request without a signature header, or signed with another token, is rejected.
    /// </summary>
    [Test]
    public void IsAuthenticRejectsMissingOrWrongSignature()
    {
        var provider = CreateProvider();
        var body = InboundBody();
        var unsigned = new SmsWebhookRequest(WebhookUrl, "application/x-www-form-urlencoded", body, new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase));
        var wrongToken = unsigned with
        {
            Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                [TwilioSmsProvider.SignatureHeader] = TwilioSmsProvider.ComputeSignature("another-token", WebhookUrl, FormUrlEncoded.Parse(body)),
            },
        };

        Assert.Multiple(() =>
        {
            Assert.That(provider.IsAuthentic(unsigned), Is.False);
            Assert.That(provider.IsAuthentic(wrongToken), Is.False);
        });
    }

    /// <summary>
    /// An inbound message webhook is parsed into its fields, with form encoding removed.
    /// </summary>
    [Test]
    public void ParseInboundMessageReadsFields()
    {
        var provider = CreateProvider();

        var message = provider.ParseInboundMessage(CreateSignedRequest(InboundBody()));

        Assert.That(message, Is.Not.Null);
        Assert.Multiple(() =>
        {
            Assert.That(message!.ProviderMessageId, Is.EqualTo("SM11111111111111111111111111111111"));
            Assert.That(message.To, Is.EqualTo("+15551234567"));
            Assert.That(message.From, Is.EqualTo("+15557654321"));
            Assert.That(message.Body, Is.EqualTo("Your code is 123456"));
        });
    }

    /// <summary>
    /// A webhook for another Twilio account, or without a message SID, carries no message for this server.
    /// </summary>
    [Test]
    public void ParseInboundMessageIgnoresOtherAccountOrMissingSid()
    {
        var provider = CreateProvider();
        var otherAccount = InboundBody().Replace(AccountSid, "AC99999999999999999999999999999999", StringComparison.Ordinal);
        var noSid = "AccountSid=" + AccountSid + "&To=%2B15551234567&From=%2B15557654321&Body=hi";

        Assert.Multiple(() =>
        {
            Assert.That(provider.ParseInboundMessage(CreateSignedRequest(otherAccount)), Is.Null);
            Assert.That(provider.ParseInboundMessage(CreateSignedRequest(noSid)), Is.Null);
        });
    }

    /// <summary>
    /// A number with an SMS application or Messaging Service set is reported as a conflict, since Twilio would ignore
    /// the number's own webhook; a plain number reports its current webhook.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task GetInboundRoutingReportsApplicationSidAsConflict()
    {
        using var routedHandler = new StubHttpMessageHandler("""{"sid":"PN1","sms_url":"https://demo.twilio.com/welcome/sms/reply","sms_application_sid":"MG123"}""");
        using var plainHandler = new StubHttpMessageHandler("""{"sid":"PN1","sms_url":"https://demo.twilio.com/welcome/sms/reply","sms_application_sid":""}""");
        using var routedClient = new HttpClient(routedHandler);
        using var plainClient = new HttpClient(plainHandler);

        var routed = await new TwilioSmsProvider(routedClient, AccountSid, AuthToken).GetInboundRoutingAsync("PN1", CancellationToken.None);
        var plain = await new TwilioSmsProvider(plainClient, AccountSid, AuthToken).GetInboundRoutingAsync("PN1", CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(routed.Conflict, Does.Contain("MG123"));
            Assert.That(plain.Conflict, Is.Null);
            Assert.That(plain.WebhookUrl, Is.EqualTo("https://demo.twilio.com/welcome/sms/reply"));
            Assert.That(plainHandler.Requests.Single().Url?.AbsolutePath, Is.EqualTo($"/2010-04-01/Accounts/{AccountSid}/IncomingPhoneNumbers/PN1.json"));
        });
    }

    /// <summary>
    /// Listing inbound messages keeps received inbound messages since the cutoff, skips outbound messages and messages
    /// still being received, follows the next page, and stops paging once a page reaches back past the cutoff.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task ListInboundMessagesFiltersAndStopsAtCutoff()
    {
        const string firstPage = """
            {"messages":[
              {"sid":"SM1","to":"+15551234567","from":"+15557654321","body":"code 1","direction":"inbound","status":"received","date_created":"Wed, 09 Dec 2026 12:05:00 +0000"},
              {"sid":"SM2","to":"+15551234567","from":"+15557654321","body":"reply","direction":"outbound-api","status":"delivered","date_created":"Wed, 09 Dec 2026 12:04:00 +0000"},
              {"sid":"SM3","to":"+15551234567","from":"+15557654321","body":"partial","direction":"inbound","status":"receiving","date_created":"Wed, 09 Dec 2026 12:03:00 +0000"}
            ],"next_page_uri":"/2010-04-01/Accounts/AC00000000000000000000000000000000/Messages.json?To=%2B15551234567&PageSize=50&Page=1&PageToken=PA1"}
            """;
        const string secondPage = """
            {"messages":[
              {"sid":"SM4","to":"+15551234567","from":"Bank","body":"code 2","direction":"inbound","status":"received","date_created":"Wed, 09 Dec 2026 12:01:00 +0000"},
              {"sid":"SM5","to":"+15551234567","from":"+15557654321","body":"too old","direction":"inbound","status":"received","date_created":"Wed, 09 Dec 2026 11:59:00 +0000"}
            ],"next_page_uri":"/2010-04-01/Accounts/AC00000000000000000000000000000000/Messages.json?Page=2&PageToken=PA2"}
            """;
        using var handler = new StubHttpMessageHandler(firstPage, secondPage);
        using var client = new HttpClient(handler);

        var messages = await new TwilioSmsProvider(client, AccountSid, AuthToken)
            .ListInboundMessagesAsync("+15551234567", new DateTime(2026, 12, 9, 12, 0, 0, DateTimeKind.Utc), CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(messages.Select(m => m.ProviderMessageId), Is.EqualTo(new[] { "SM1", "SM4" }));
            Assert.That(messages[0].Body, Is.EqualTo("code 1"));
            Assert.That(messages[1].From, Is.EqualTo("Bank"));
            Assert.That(messages[0].ReceivedAt, Is.EqualTo(new DateTime(2026, 12, 9, 12, 5, 0, DateTimeKind.Utc)));
            Assert.That(handler.Requests, Has.Count.EqualTo(2));
            Assert.That(handler.Requests[0].Url?.PathAndQuery, Is.EqualTo($"/2010-04-01/Accounts/{AccountSid}/Messages.json?To=%2B15551234567&PageSize=50"));
            Assert.That(handler.Requests[1].Url?.Query, Does.Contain("PageToken=PA1"));
        });
    }

    /// <summary>
    /// Clearing a number's webhook sends an empty SmsUrl, which also removes Twilio's demo auto-reply.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task ConfigureInboundWebhookWithNullClearsSmsUrl()
    {
        using var handler = new StubHttpMessageHandler("""{"sid":"PN1"}""");
        using var client = new HttpClient(handler);

        await new TwilioSmsProvider(client, AccountSid, AuthToken).ConfigureInboundWebhookAsync("PN1", null, CancellationToken.None);

        Assert.Multiple(() =>
        {
            Assert.That(handler.Requests.Single().Method, Is.EqualTo(HttpMethod.Post));
            Assert.That(handler.RequestBodies.Single(), Is.EqualTo("SmsUrl=&SmsMethod=POST"));
        });
    }

    /// <summary>
    /// Twilio timestamps are RFC 2822 and are read as UTC; anything else is not a date.
    /// </summary>
    [Test]
    public void ParseDateReadsTwilioTimestamps()
    {
        Assert.Multiple(() =>
        {
            Assert.That(TwilioSmsProvider.ParseDate("Fri, 24 May 2019 17:18:28 +0000"), Is.EqualTo(new DateTime(2019, 5, 24, 17, 18, 28, DateTimeKind.Utc)));
            Assert.That(TwilioSmsProvider.ParseDate("Fri, 24 May 2019 19:18:28 +0200"), Is.EqualTo(new DateTime(2019, 5, 24, 17, 18, 28, DateTimeKind.Utc)));
            Assert.That(TwilioSmsProvider.ParseDate(null), Is.Null);
            Assert.That(TwilioSmsProvider.ParseDate("yesterday"), Is.Null);
        });
    }

    private static TwilioSmsProvider CreateProvider() => new(new HttpClient(), AccountSid, AuthToken);

    private static string InboundBody() =>
        "ToCountry=US&SmsMessageSid=SM11111111111111111111111111111111&NumMedia=0&Body=Your%20code%20is%20123456" +
        "&To=%2B15551234567&MessageSid=SM11111111111111111111111111111111&AccountSid=" + AccountSid +
        "&From=%2B15557654321&ApiVersion=2010-04-01";

    private static SmsWebhookRequest CreateSignedRequest(string body)
    {
        var signature = TwilioSmsProvider.ComputeSignature(AuthToken, WebhookUrl, FormUrlEncoded.Parse(body));
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) { [TwilioSmsProvider.SignatureHeader] = signature };
        return new SmsWebhookRequest(WebhookUrl, "application/x-www-form-urlencoded", body, headers);
    }
}
