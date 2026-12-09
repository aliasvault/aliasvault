//-----------------------------------------------------------------------
// <copyright file="SmsWebhookHttpTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.Sms;

using System.Net;
using AliasServerDb;
using AliasVault.Api.Controllers.V2.Sms;
using AliasVault.IntegrationTests.Sms.Helpers;
using AliasVault.IntegrationTests.SmtpServer;
using AliasVault.Sms;
using AliasVault.Sms.Providers;
using AliasVault.Sms.Providers.Twilio;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

/// <summary>
/// Tests the SMS webhook endpoint over HTTP, through the MVC pipeline, with real Twilio signatures. These cover what
/// service-level tests cannot: that the controller verifies the signature over the body it actually received.
/// </summary>
[TestFixture]
public class SmsWebhookHttpTests
{
    private const string AccountSid = "AC00000000000000000000000000000000";
    private const string AuthToken = "test-auth-token";
    private const string Number = "+15551234567";
    private const string WebhookPath = "/v2/SmsWebhook/twilio";

    private IHost _testHost;
    private TestHostBuilder _testHostBuilder;
    private WebApplication _app;
    private HttpClient _client;
    private SmsConnectionService _connections;

    /// <summary>
    /// Setup logic for every test: a database with a Twilio number assigned to a user, and the webhook controller
    /// hosted in memory.
    /// </summary>
    /// <returns>Task.</returns>
    [SetUp]
    public async Task Setup()
    {
        _testHostBuilder = new TestHostBuilder();
        _testHost = _testHostBuilder.Build();

        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            var (_, _, manifest, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "smsuser", "smsuser@example.tld", SmtpServerTests.PublicKey);
            var now = DateTime.UtcNow;
            dbContext.PhoneNumbers.Add(new PhoneNumber
            {
                Id = Guid.NewGuid(),
                Number = Number,
                Provider = TwilioSmsProvider.ProviderName,
                ProviderNumberId = "PN1",
                State = PhoneNumberState.Assigned,
                VaultManifestId = manifest.ManifestId,
                AssignedAt = now,
                CreatedAt = now,
                UpdatedAt = now,
            });
            await dbContext.SaveChangesAsync();
        }

        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddControllers().AddApplicationPart(typeof(SmsWebhookController).Assembly);
        builder.Services.AddApiVersioning().AddMvc();

        // A real Twilio connection, stored in the server settings like the admin page does, with the auth token in the secrets.
        _connections = new SmsConnectionService(_testHost.Services.GetRequiredService<IAliasServerDbContextFactory>(), new SmsProviderFactory(new HttpClient()), new FakeSmsSecrets { TwilioAuthToken = AuthToken }, TimeProvider.System);
        await _connections.SaveAsync(new SmsConfig
        {
            Provider = TwilioSmsProvider.ProviderName,
            WebhookBaseUrl = new Uri(TestHostBuilder.WebhookBaseUrl),
            TwilioAccountSid = AccountSid,
        });
        builder.Services.AddSingleton(_connections);
        builder.Services.AddSingleton(_testHost.Services.GetRequiredService<SmsIngestService>());

        _app = builder.Build();
        _app.MapControllers();
        await _app.StartAsync();
        _client = _app.GetTestClient();
    }

    /// <summary>
    /// Tear down logic for every test.
    /// </summary>
    /// <returns>Task.</returns>
    [TearDown]
    public async Task TearDown()
    {
        _client.Dispose();
        await _app.StopAsync();
        await _app.DisposeAsync();
        _testHost.Dispose();
        await _testHostBuilder.DisposeAsync();
    }

    /// <summary>
    /// A correctly signed webhook is acknowledged with TwiML and its message is stored.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task SignedWebhookIsAcknowledgedAndStored()
    {
        var fields = InboundFields("SM1");
        var response = await PostAsync(fields, Sign(fields));
        var body = await response.Content.ReadAsStringAsync();

        Assert.Multiple(() =>
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo("text/xml"));
            Assert.That(body, Does.Contain("<Response></Response>"));
        });
        Assert.That(await CountMessagesAsync(), Is.EqualTo(1));
    }

    /// <summary>
    /// Webhooks without a valid signature for the body they carry are rejected and nothing is stored. A signature
    /// computed over no fields must not match a request that has fields: that is what happened when MVC form binding
    /// consumed the body before the controller read it.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task UnsignedOrMissignedWebhookIsRejected()
    {
        var fields = InboundFields("SM1");
        var unsigned = await PostAsync(fields, null);
        var wrongToken = await PostAsync(fields, TwilioSmsProvider.ComputeSignature("other-token", TestHostBuilder.WebhookBaseUrl + WebhookPath, fields));
        var signedOverNoFields = await PostAsync(fields, Sign([]));
        var tampered = await PostAsync(InboundFields("SM1", body: "tampered"), Sign(fields));

        Assert.Multiple(() =>
        {
            Assert.That(unsigned.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(wrongToken.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(signedOverNoFields.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(tampered.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
        });
        Assert.That(await CountMessagesAsync(), Is.EqualTo(0));
    }

    /// <summary>
    /// A webhook for a provider that is not configured is not found.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task WebhookForUnknownProviderIsNotFound()
    {
        var fields = InboundFields("SM1");
        using var content = new FormUrlEncodedContent(fields);
        var response = await _client.PostAsync("/v2/SmsWebhook/other", content);

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
    }

    /// <summary>
    /// Once the admin disconnects the provider, the API stops accepting its webhooks right away, without a restart.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task WebhookIsNotFoundAfterDisconnect()
    {
        await _connections.ClearAsync();

        var fields = InboundFields("SM1");
        var response = await PostAsync(fields, Sign(fields));

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
        Assert.That(await CountMessagesAsync(), Is.EqualTo(0));
    }

    /// <summary>
    /// In pull mode messages are read from the provider's log, so the webhook is not served.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task WebhookIsNotFoundInPullMode()
    {
        var config = await _connections.GetConfigAsync();
        config.DeliveryMode = SmsDeliveryMode.Pull;
        await _connections.SaveAsync(config);

        var fields = InboundFields("SM1");
        var response = await PostAsync(fields, Sign(fields));

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
        Assert.That(await CountMessagesAsync(), Is.EqualTo(0));
    }

    private static List<KeyValuePair<string, string>> InboundFields(string messageSid, string body = "Your code is 123456") =>
    [
        new("AccountSid", AccountSid),
        new("MessageSid", messageSid),
        new("From", "+15557654321"),
        new("To", Number),
        new("Body", body),
    ];

    private static string Sign(IEnumerable<KeyValuePair<string, string>> fields) =>
        TwilioSmsProvider.ComputeSignature(AuthToken, TestHostBuilder.WebhookBaseUrl + WebhookPath, fields);

    private async Task<HttpResponseMessage> PostAsync(IEnumerable<KeyValuePair<string, string>> fields, string? signature)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, WebhookPath) { Content = new FormUrlEncodedContent(fields) };
        if (signature is not null)
        {
            request.Headers.Add(TwilioSmsProvider.SignatureHeader, signature);
        }

        return await _client.SendAsync(request);
    }

    private async Task<int> CountMessagesAsync()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        return await dbContext.SmsMessages.CountAsync();
    }
}
