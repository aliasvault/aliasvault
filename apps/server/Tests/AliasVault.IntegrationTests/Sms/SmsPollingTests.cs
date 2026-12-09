//-----------------------------------------------------------------------
// <copyright file="SmsPollingTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.Sms;

using AliasServerDb;
using AliasVault.IntegrationTests.Sms.Helpers;
using AliasVault.IntegrationTests.SmtpServer;
using AliasVault.Sms;
using AliasVault.Sms.Providers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

/// <summary>
/// Integration tests for pull mode: polling the provider's message log, and routing numbers for the delivery mode.
/// </summary>
[TestFixture]
public class SmsPollingTests
{
    private const string Number = "+15551234567";

    private IHost _testHost;
    private TestHostBuilder _testHostBuilder;

    private SmsPollingService Poller => _testHost.Services.GetRequiredService<SmsPollingService>();

    /// <summary>
    /// Setup logic for every test.
    /// </summary>
    [SetUp]
    public void Setup()
    {
        _testHostBuilder = new TestHostBuilder();
        _testHost = _testHostBuilder.Build();
    }

    /// <summary>
    /// Tear down logic for every test.
    /// </summary>
    /// <returns>Task.</returns>
    [TearDown]
    public async Task TearDown()
    {
        _testHost.Dispose();
        await _testHostBuilder.DisposeAsync();
    }

    /// <summary>
    /// While the connection is in push mode, polling does nothing and reports itself idle.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PollingIsIdleInPushMode()
    {
        var phoneNumber = await SeedAssignedNumberAsync();
        _testHostBuilder.Provider.MessageLog.Add(new InboundSms("SM1", Number, "+15557654321", "hi", phoneNumber.AssignedAt!.Value.AddMinutes(1)));

        var result = await Poller.PollAsync();

        Assert.Multiple(() =>
        {
            Assert.That(result.IsActive, Is.False);
            Assert.That(_testHostBuilder.Provider.Polls, Is.Empty);
        });
        Assert.That(await CountMessagesAsync(), Is.EqualTo(0));
    }

    /// <summary>
    /// In pull mode a poll stores the messages that arrived since the number was assigned, a second poll stores
    /// nothing new, and the configured interval is reported back.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PollingStoresNewMessagesOnce()
    {
        await UsePullModeAsync(TimeSpan.FromSeconds(45));
        var phoneNumber = await SeedAssignedNumberAsync();
        var assignedAt = phoneNumber.AssignedAt!.Value;
        _testHostBuilder.Provider.MessageLog.Add(new InboundSms("SM1", Number, "+15557654321", "Your code is 123456", assignedAt.AddSeconds(5)));
        _testHostBuilder.Provider.MessageLog.Add(new InboundSms("SM2", Number, "+15557654321", "Your code is 654321", assignedAt.AddSeconds(10)));

        var first = await Poller.PollAsync();
        var second = await Poller.PollAsync();

        Assert.Multiple(() =>
        {
            Assert.That(first.IsActive, Is.True);
            Assert.That(first.Interval, Is.EqualTo(TimeSpan.FromSeconds(45)));
            Assert.That(first.Stored, Is.EqualTo(2));
            Assert.That(second.Stored, Is.EqualTo(0));
            Assert.That(_testHostBuilder.Provider.Polls.Select(p => p.Number), Is.All.EqualTo(Number));
        });
        Assert.That(await CountMessagesAsync(), Is.EqualTo(2));
    }

    /// <summary>
    /// A poll never reads back past the number's assignment, and a polled message from before the assignment is
    /// rejected at ingest as well, so a new holder of a number never gets a previous holder's messages.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PollingNeverDeliversMessagesFromBeforeAssignment()
    {
        await UsePullModeAsync(SmsConfig.DefaultPollInterval);
        var phoneNumber = await SeedAssignedNumberAsync();
        var assignedAt = phoneNumber.AssignedAt!.Value;
        _testHostBuilder.Provider.MessageLog.Add(new InboundSms("SM1", Number, "+15557654321", "for the previous holder", assignedAt.AddHours(-1)));

        var result = await Poller.PollAsync();
        var direct = await _testHost.Services.GetRequiredService<SmsIngestService>()
            .IngestAsync(FakeSmsProvider.ProviderName, new InboundSms("SM2", Number, "+15557654321", "for the previous holder", assignedAt.AddMinutes(-1)));

        Assert.Multiple(() =>
        {
            Assert.That(result.Stored, Is.EqualTo(0));
            Assert.That(_testHostBuilder.Provider.Polls.Single().Since, Is.EqualTo(assignedAt).Within(TimeSpan.FromMilliseconds(1)));
            Assert.That(direct, Is.EqualTo(SmsIngestResult.NotAssigned));
        });
        Assert.That(await CountMessagesAsync(), Is.EqualTo(0));
    }

    /// <summary>
    /// A pull mode connection needs no public URL, and the poll interval is stored within the allowed range.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PullModeConnectionNeedsNoPublicUrl()
    {
        await UsePullModeAsync(TimeSpan.FromSeconds(1));

        var connections = _testHost.Services.GetRequiredService<SmsConnectionService>();
        var config = await connections.GetConfigAsync();

        Assert.Multiple(async () =>
        {
            Assert.That(await connections.GetConnectionAsync(), Is.Not.Null);
            Assert.That(config.DeliveryMode, Is.EqualTo(SmsDeliveryMode.Pull));
            Assert.That(config.WebhookBaseUrl, Is.Null);
            Assert.That(config.PollInterval, Is.EqualTo(SmsConfig.MinPollInterval));
        });
    }

    /// <summary>
    /// Assigning a number in pull mode clears its webhook instead of pointing it here, and is not blocked by a
    /// Messaging Service, since the message log has every message whatever the routing.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task AssignInPullModeClearsWebhook()
    {
        await UsePullModeAsync(SmsConfig.DefaultPollInterval);
        var (user, number) = await SeedUserAndAvailableNumberAsync();
        _testHostBuilder.Provider.Routing = new InboundRouting("https://demo.twilio.com/welcome/sms/reply", "Routed through MG123.");

        var result = await _testHost.Services.GetRequiredService<PhoneNumberPoolService>().AssignToUserAsync(number.Id, user.Id);

        Assert.Multiple(() =>
        {
            Assert.That(result, Is.EqualTo(PhoneNumberAssignResult.Assigned));
            Assert.That(_testHostBuilder.Provider.ConfiguredWebhooks, Is.EqualTo(new[] { (number.ProviderNumberId!, (string?)null) }));
        });
    }

    /// <summary>
    /// After the connection changes, reapplying the routing points assigned numbers at the new webhook, and clears
    /// it again when switching to pull mode. Available numbers are left alone.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task ReapplyRoutingFollowsConnectionChanges()
    {
        var assigned = await SeedAssignedNumberAsync();
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            dbContext.PhoneNumbers.Add(new PhoneNumber
            {
                Id = Guid.NewGuid(),
                Number = "+15550000009",
                Provider = FakeSmsProvider.ProviderName,
                ProviderNumberId = "PN9",
                State = PhoneNumberState.Available,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow,
            });
            await dbContext.SaveChangesAsync();
        }

        var connections = _testHost.Services.GetRequiredService<SmsConnectionService>();
        var pool = _testHost.Services.GetRequiredService<PhoneNumberPoolService>();
        await connections.SaveAsync(new SmsConfig { Provider = FakeSmsProvider.ProviderName, WebhookBaseUrl = new Uri("https://new.example.tld/api") });
        var toPush = await pool.ReapplyRoutingAsync();
        await UsePullModeAsync(SmsConfig.DefaultPollInterval);
        var toPull = await pool.ReapplyRoutingAsync();

        Assert.Multiple(() =>
        {
            Assert.That(toPush, Is.EqualTo((1, 0)));
            Assert.That(toPull, Is.EqualTo((1, 0)));
            Assert.That(
                _testHostBuilder.Provider.ConfiguredWebhooks,
                Is.EqualTo(new[] { (assigned.ProviderNumberId!, (string?)"https://new.example.tld/api/v2/SmsWebhook/fake"), (assigned.ProviderNumberId!, null) }));
        });
    }

    private Task UsePullModeAsync(TimeSpan interval) => _testHost.Services.GetRequiredService<SmsConnectionService>()
        .SaveAsync(new SmsConfig { Provider = FakeSmsProvider.ProviderName, DeliveryMode = SmsDeliveryMode.Pull, PollInterval = interval });

    private async Task<PhoneNumber> SeedAssignedNumberAsync()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var (_, _, manifest, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "smsuser", "smsuser@example.tld", SmtpServerTests.PublicKey);
        var now = DateTime.UtcNow;
        var phoneNumber = new PhoneNumber
        {
            Id = Guid.NewGuid(),
            Number = Number,
            Provider = FakeSmsProvider.ProviderName,
            ProviderNumberId = "PN1",
            State = PhoneNumberState.Assigned,
            VaultManifestId = manifest.ManifestId,
            AssignedAt = now,
            CreatedAt = now,
            UpdatedAt = now,
        };
        dbContext.PhoneNumbers.Add(phoneNumber);
        await dbContext.SaveChangesAsync();
        return phoneNumber;
    }

    private async Task<(AliasVaultUser User, PhoneNumber Number)> SeedUserAndAvailableNumberAsync()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var (user, _, _, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "smsuser", "smsuser@example.tld", SmtpServerTests.PublicKey);
        var now = DateTime.UtcNow;
        var phoneNumber = new PhoneNumber
        {
            Id = Guid.NewGuid(),
            Number = Number,
            Provider = FakeSmsProvider.ProviderName,
            ProviderNumberId = "PN1",
            State = PhoneNumberState.Available,
            CreatedAt = now,
            UpdatedAt = now,
        };
        dbContext.PhoneNumbers.Add(phoneNumber);
        await dbContext.SaveChangesAsync();
        return (user, phoneNumber);
    }

    private async Task<int> CountMessagesAsync()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        return await dbContext.SmsMessages.CountAsync();
    }
}
