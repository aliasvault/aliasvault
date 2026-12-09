//-----------------------------------------------------------------------
// <copyright file="SmsTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.Sms;

using AliasServerDb;
using AliasVault.Cryptography;
using AliasVault.IntegrationTests.Sms.Helpers;
using AliasVault.IntegrationTests.SmtpServer;
using AliasVault.Shared.Models.Enums;
using AliasVault.Sms;
using AliasVault.Sms.Providers;
using AliasVault.TaskRunner.Tasks;
using AliasVault.Tests.Shared;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;

/// <summary>
/// Integration tests for SMS ingest and the phone number pool against a real database.
/// </summary>
[TestFixture]
public class SmsTests
{
    /// <summary>
    /// The test host instance.
    /// </summary>
    private IHost _testHost;

    /// <summary>
    /// The test host builder instance.
    /// </summary>
    private TestHostBuilder _testHostBuilder;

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
    /// A message to an assigned number is stored encrypted for that vault's delivery key and decrypts with its private key.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task IngestStoresMessageEncryptedForAssignedVault()
    {
        var (_, deliveryKey, number) = await SeedAssignedNumberAsync("+15551234567");

        // The provider's formatting of the number does not matter.
        var result = await Ingest(new InboundSms("SM1", "+1 (555) 123-4567", "+15557654321", "Your code is 123456"));

        Assert.That(result, Is.EqualTo(SmsIngestResult.Stored));

        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var stored = await dbContext.SmsMessages.Include(m => m.DecryptionKeys).SingleAsync();
        Assert.Multiple(() =>
        {
            Assert.That(stored.PhoneNumberId, Is.EqualTo(number.Id));
            Assert.That(stored.Body, Does.Not.Contain("123456"), "The body must be encrypted at rest.");
            Assert.That(stored.From, Does.Not.Contain("7654321"), "The sender must be encrypted at rest.");
            Assert.That(stored.DecryptionKeys.Select(d => d.VaultManifestDeliveryKeyId), Is.EqualTo(new[] { deliveryKey.Id }));
        });

        var symmetricKey = TestDecryption.DecryptSymmetricKeyWithRsa(stored.DecryptionKeys[0].EncryptedSymmetricKey, SmtpServerTests.PrivateKey);
        Assert.Multiple(() =>
        {
            Assert.That(Encryption.SymmetricDecrypt(stored.From, symmetricKey), Is.EqualTo("+15557654321"));
            Assert.That(Encryption.SymmetricDecrypt(stored.Body, symmetricKey), Is.EqualTo("Your code is 123456"));
        });
    }

    /// <summary>
    /// Messages to numbers that are unknown, in the pool but unassigned, or disabled are not stored.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task IngestRejectsUnknownUnassignedAndDisabledNumbers()
    {
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            dbContext.PhoneNumbers.Add(CreateNumber("+15550000001", PhoneNumberState.Available));
            dbContext.PhoneNumbers.Add(CreateNumber("+15550000002", PhoneNumberState.Disabled));
            await dbContext.SaveChangesAsync();
        }

        var unknown = await Ingest(new InboundSms("SM1", "+15559999999", "+15557654321", "hi"));
        var invalid = await Ingest(new InboundSms("SM2", "not-a-number", "+15557654321", "hi"));
        var unassigned = await Ingest(new InboundSms("SM3", "+15550000001", "+15557654321", "hi"));
        var disabled = await Ingest(new InboundSms("SM4", "+15550000002", "+15557654321", "hi"));

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var storedCount = await verifyContext.SmsMessages.CountAsync();
        Assert.Multiple(() =>
        {
            Assert.That(unknown, Is.EqualTo(SmsIngestResult.UnknownNumber));
            Assert.That(invalid, Is.EqualTo(SmsIngestResult.UnknownNumber));
            Assert.That(unassigned, Is.EqualTo(SmsIngestResult.NotAssigned));
            Assert.That(disabled, Is.EqualTo(SmsIngestResult.NotAssigned));
            Assert.That(storedCount, Is.Zero);
        });
    }

    /// <summary>
    /// A webhook the provider retries with the same message id is stored once.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task IngestStoresRetriedMessageOnce()
    {
        await SeedAssignedNumberAsync("+15551234567");
        var message = new InboundSms("SM1", "+15551234567", "+15557654321", "hello");

        var first = await Ingest(message);
        var second = await Ingest(message);

        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var storedCount = await dbContext.SmsMessages.CountAsync();
        Assert.Multiple(() =>
        {
            Assert.That(first, Is.EqualTo(SmsIngestResult.Stored));
            Assert.That(second, Is.EqualTo(SmsIngestResult.Duplicate));
            Assert.That(storedCount, Is.EqualTo(1));
        });
    }

    /// <summary>
    /// Importing adds the provider's numbers as available without configuring anything at the provider; assigning
    /// points the number's webhook at this server and files it under the user's personal vault.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PoolImportsNumbersAndAssignsToPersonalVault()
    {
        AliasVaultUser user;
        VaultManifest manifest;
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            (user, _, manifest, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "smsuser", "smsuser@example.tld", SmtpServerTests.PublicKey);
        }

        _testHostBuilder.Provider.Numbers.Add(new ProviderPhoneNumber("PN1", "+15551110001"));
        _testHostBuilder.Provider.Numbers.Add(new ProviderPhoneNumber("PN2", "+15551110002"));
        var pool = _testHost.Services.GetRequiredService<PhoneNumberPoolService>();

        Assert.That(await pool.ImportFromProviderAsync(), Is.EqualTo(2));
        Assert.That(await pool.ImportFromProviderAsync(), Is.Zero, "Importing again adds nothing.");
        Assert.That(_testHostBuilder.Provider.ConfiguredWebhooks, Is.Empty, "Importing must not change anything at the provider.");

        Guid numberId;
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            numberId = (await dbContext.PhoneNumbers.SingleAsync(p => p.Number == "+15551110001")).Id;
        }

        Assert.That(await pool.AssignToUserAsync(numberId, user.Id), Is.EqualTo(PhoneNumberAssignResult.Assigned));

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var assigned = await verifyContext.PhoneNumbers.SingleAsync(p => p.Id == numberId);
        Assert.Multiple(() =>
        {
            Assert.That(assigned.State, Is.EqualTo(PhoneNumberState.Assigned));
            Assert.That(assigned.VaultManifestId, Is.EqualTo(manifest.ManifestId));
            Assert.That(assigned.AssignedAt, Is.Not.Null);
            Assert.That(_testHostBuilder.Provider.ConfiguredWebhooks, Is.EqualTo(new[] { ("PN1", TestHostBuilder.WebhookBaseUrl + "/v2/SmsWebhook/fake") }));
        });
    }

    /// <summary>
    /// A number assigned to one user cannot be assigned to another; once released it stops receiving, and the
    /// messages already received stay readable for the vault they were encrypted for.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PoolAssignmentIsExclusiveAndReleaseStopsDelivery()
    {
        var (_, _, number) = await SeedAssignedNumberAsync("+15551234567");
        AliasVaultUser otherUser;
        Guid otherManifestId;
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            (otherUser, _, var otherManifest, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "otheruser", "otheruser@example.tld", SmtpServerTests.PublicKey);
            otherManifestId = otherManifest.ManifestId;
        }

        var pool = _testHost.Services.GetRequiredService<PhoneNumberPoolService>();
        Assert.That(await pool.AssignToUserAsync(number.Id, otherUser.Id), Is.EqualTo(PhoneNumberAssignResult.NumberNotAvailable));

        Assert.That(await Ingest(new InboundSms("SM1", "+15551234567", "+15557654321", "before release")), Is.EqualTo(SmsIngestResult.Stored));
        Assert.That(await pool.ReleaseAsync(number.Id, otherManifestId), Is.False, "A release for a vault the number is not assigned to is refused.");
        Assert.That(await pool.ReleaseAsync(number.Id, number.VaultManifestId), Is.True);
        Assert.That(await pool.ReleaseAsync(number.Id, number.VaultManifestId), Is.False, "An available number is not released again.");
        Assert.That(await Ingest(new InboundSms("SM2", "+15551234567", "+15557654321", "after release")), Is.EqualTo(SmsIngestResult.NotAssigned));

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        Assert.That(await verifyContext.SmsMessages.CountAsync(), Is.EqualTo(1), "The message received before the release is kept.");
    }

    /// <summary>
    /// Only available numbers can be disabled, and only disabled numbers enabled again; an assigned number must be
    /// released first.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PoolDisablesOnlyUnassignedNumbers()
    {
        var (_, _, assigned) = await SeedAssignedNumberAsync("+15551234567");
        var available = CreateNumber("+15550000001", PhoneNumberState.Available);
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            dbContext.PhoneNumbers.Add(available);
            await dbContext.SaveChangesAsync();
        }

        var pool = _testHost.Services.GetRequiredService<PhoneNumberPoolService>();
        var disableAssigned = await pool.SetDisabledAsync(assigned.Id, true);
        var disableAvailable = await pool.SetDisabledAsync(available.Id, true);
        var disableAgain = await pool.SetDisabledAsync(available.Id, true);
        var ingestWhileDisabled = await Ingest(new InboundSms("SM1", "+15550000001", "+15557654321", "hi"));
        var enable = await pool.SetDisabledAsync(available.Id, false);

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var states = await verifyContext.PhoneNumbers.ToDictionaryAsync(p => p.Id, p => p.State);
        Assert.Multiple(() =>
        {
            Assert.That(disableAssigned, Is.False, "An assigned number is not disabled without being released.");
            Assert.That(disableAvailable, Is.True);
            Assert.That(disableAgain, Is.False);
            Assert.That(ingestWhileDisabled, Is.EqualTo(SmsIngestResult.NotAssigned));
            Assert.That(enable, Is.True);
            Assert.That(states[assigned.Id], Is.EqualTo(PhoneNumberState.Assigned));
            Assert.That(states[available.Id], Is.EqualTo(PhoneNumberState.Available));
        });
    }

    /// <summary>
    /// Deleting the vault a number is assigned to leaves the number stored as Assigned with no vault. The pool treats
    /// it as available, so it can be assigned to someone else right away.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task NumberOfDeletedVaultCanBeAssignedAgain()
    {
        var (_, _, number) = await SeedAssignedNumberAsync("+15551234567");
        await DeleteManifestAsync(number.VaultManifestId!.Value);

        AliasVaultUser otherUser;
        Guid otherManifestId;
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            (otherUser, _, var otherManifest, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "otheruser", "otheruser@example.tld", SmtpServerTests.PublicKey);
            otherManifestId = otherManifest.ManifestId;
        }

        var ingestAfterDelete = await Ingest(new InboundSms("SM1", "+15551234567", "+15557654321", "hi"));
        var assign = await _testHost.Services.GetRequiredService<PhoneNumberPoolService>().AssignToUserAsync(number.Id, otherUser.Id);

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var reassigned = await verifyContext.PhoneNumbers.SingleAsync();
        Assert.Multiple(() =>
        {
            Assert.That(ingestAfterDelete, Is.EqualTo(SmsIngestResult.NotAssigned));
            Assert.That(assign, Is.EqualTo(PhoneNumberAssignResult.Assigned));
            Assert.That(reassigned.State, Is.EqualTo(PhoneNumberState.Assigned));
            Assert.That(reassigned.VaultManifestId, Is.EqualTo(otherManifestId));
        });
    }

    /// <summary>
    /// The orphaned SMS cleanup task deletes messages whose vault is gone and returns the vault's numbers to the pool,
    /// while leaving messages and numbers of existing vaults alone.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task OrphanedSmsCleanupRemovesMessagesAndFreesNumbersOfDeletedVaults()
    {
        var (_, _, deletedNumber) = await SeedAssignedNumberAsync("+15551234567");
        Assert.That(await Ingest(new InboundSms("SM1", "+15551234567", "+15557654321", "for a vault that will be deleted")), Is.EqualTo(SmsIngestResult.Stored));

        PhoneNumber keptNumber;
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            var (_, _, otherManifest, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "otheruser", "otheruser@example.tld", SmtpServerTests.PublicKey);
            keptNumber = CreateNumber("+15550000001", PhoneNumberState.Assigned, otherManifest.ManifestId);
            dbContext.PhoneNumbers.Add(keptNumber);
            await dbContext.SaveChangesAsync();
        }

        Assert.That(await Ingest(new InboundSms("SM2", "+15550000001", "+15557654321", "for a vault that stays")), Is.EqualTo(SmsIngestResult.Stored));
        await DeleteManifestAsync(deletedNumber.VaultManifestId!.Value);

        var task = new OrphanedSmsCleanupTask(NullLogger<OrphanedSmsCleanupTask>.Instance, _testHost.Services.GetRequiredService<IAliasServerDbContextFactory>());
        await task.ExecuteAsync(CancellationToken.None);

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var remainingMessages = await verifyContext.SmsMessages.Select(m => m.ProviderMessageId).ToListAsync();
        var numbers = await verifyContext.PhoneNumbers.ToDictionaryAsync(p => p.Id);
        Assert.Multiple(() =>
        {
            Assert.That(remainingMessages, Is.EqualTo(new[] { "SM2" }));
            Assert.That(numbers[deletedNumber.Id].State, Is.EqualTo(PhoneNumberState.Available));
            Assert.That(numbers[deletedNumber.Id].AssignedAt, Is.Null);
            Assert.That(numbers[keptNumber.Id].State, Is.EqualTo(PhoneNumberState.Assigned));
            Assert.That(numbers[keptNumber.Id].VaultManifestId, Is.EqualTo(keptNumber.VaultManifestId));
        });
    }

    /// <summary>
    /// A number whose messages the provider routes through another application is not assigned, and its webhook is
    /// left alone.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task AssignRefusesNumberRoutedElsewhereAtProvider()
    {
        var (user, number) = await SeedUserAndAvailableNumberAsync("+15550000001");
        _testHostBuilder.Provider.Routing = new InboundRouting("https://other.example.tld/sms", "Routed through MG123.");

        var result = await _testHost.Services.GetRequiredService<PhoneNumberPoolService>().AssignToUserAsync(number.Id, user.Id);

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var stored = await verifyContext.PhoneNumbers.SingleAsync();
        Assert.Multiple(() =>
        {
            Assert.That(result, Is.EqualTo(PhoneNumberAssignResult.RoutedElsewhere));
            Assert.That(_testHostBuilder.Provider.ConfiguredWebhooks, Is.Empty);
            Assert.That(stored.State, Is.EqualTo(PhoneNumberState.Available));
        });
    }

    /// <summary>
    /// The connection set up on the admin page is stored in the server settings and read back as entered, while the
    /// auth token only ever comes from the secrets and is never written to the database. After a disconnect there is
    /// no connection and numbers cannot be assigned, and the token is left in the secrets.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task ConnectionIsStoredInSettingsAndDisconnectStopsAssignment()
    {
        _testHostBuilder.Secrets.TwilioAuthToken = "secret-from-file";
        var connections = _testHost.Services.GetRequiredService<SmsConnectionService>();
        await connections.SaveAsync(new SmsConfig
        {
            Provider = FakeSmsProvider.ProviderName,
            WebhookBaseUrl = new Uri("https://other.example.tld/api"),
            TwilioAccountSid = "AC123",
            TwilioAuthToken = "token-passed-to-save",
        });

        var stored = await connections.GetConfigAsync();
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            var settingValues = await dbContext.ServerSettings.Select(s => s.Value).ToListAsync();
            Assert.Multiple(() =>
            {
                Assert.That(stored.Provider, Is.EqualTo(FakeSmsProvider.ProviderName));
                Assert.That(stored.GetWebhookUrl(FakeSmsProvider.ProviderName), Is.EqualTo("https://other.example.tld/api/v2/SmsWebhook/fake"));
                Assert.That(stored.TwilioAccountSid, Is.EqualTo("AC123"));
                Assert.That(stored.TwilioAuthToken, Is.EqualTo("secret-from-file"));
                Assert.That(settingValues, Has.None.EqualTo("token-passed-to-save").And.None.EqualTo("secret-from-file"));
            });
        }

        var (user, number) = await SeedUserAndAvailableNumberAsync("+15550000001");
        await connections.ClearAsync();
        var result = await _testHost.Services.GetRequiredService<PhoneNumberPoolService>().AssignToUserAsync(number.Id, user.Id);
        var connection = await connections.GetConnectionAsync();
        var cleared = await connections.GetConfigAsync();

        Assert.Multiple(() =>
        {
            Assert.That(connection, Is.Null);
            Assert.That(cleared.TwilioAuthToken, Is.EqualTo("secret-from-file"));
            Assert.That(result, Is.EqualTo(PhoneNumberAssignResult.NotConnected));
            Assert.That(_testHostBuilder.Provider.ConfiguredWebhooks, Is.Empty);
        });
    }

    /// <summary>
    /// When another assignment claims the number while the webhook is being configured, the slower assignment fails
    /// instead of overwriting the first.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task ConcurrentAssignmentDoesNotOverwriteEarlierClaim()
    {
        var (user, number) = await SeedUserAndAvailableNumberAsync("+15550000001");
        Guid otherManifestId;
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            var (_, _, otherManifest, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "otheruser", "otheruser@example.tld", SmtpServerTests.PublicKey);
            otherManifestId = otherManifest.ManifestId;
        }

        _testHostBuilder.Provider.OnConfigureWebhook = async () =>
        {
            await using var dbContext = await _testHostBuilder.GetDbContextAsync();
            await dbContext.PhoneNumbers.Where(p => p.Id == number.Id).ExecuteUpdateAsync(s => s
                .SetProperty(p => p.State, PhoneNumberState.Assigned)
                .SetProperty(p => p.VaultManifestId, otherManifestId));
        };

        var result = await _testHost.Services.GetRequiredService<PhoneNumberPoolService>().AssignToUserAsync(number.Id, user.Id);

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var stored = await verifyContext.PhoneNumbers.SingleAsync();
        Assert.Multiple(() =>
        {
            Assert.That(result, Is.EqualTo(PhoneNumberAssignResult.NumberNotAvailable));
            Assert.That(stored.VaultManifestId, Is.EqualTo(otherManifestId));
        });
    }

    /// <summary>
    /// A number assigned to a shared vault receives messages encrypted for that vault's delivery key, which every
    /// member can decrypt, the same as mail to a shared vault's email aliases.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task NumberAssignedToSharedVaultEncryptsForSharedVaultKey()
    {
        var (_, number) = await SeedUserAndAvailableNumberAsync("+15550000001");
        Guid sharedManifestId;
        Guid sharedKeyId;
        await using (var dbContext = await _testHostBuilder.GetDbContextAsync())
        {
            var (otherUser, _, _, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "otheruser", "otheruser@example.tld", SmtpServerTests.PublicKey);
            var owner = await dbContext.AliasVaultUsers.SingleAsync(u => u.UserName == "smsuser");
            var now = DateTime.UtcNow;
            var group = new Group { Id = Guid.NewGuid(), Name = "Shared", Type = GroupType.Shared, CreatedAt = now, UpdatedAt = now };
            dbContext.Groups.Add(group);
            dbContext.GroupMembers.Add(new GroupMember { Id = Guid.NewGuid(), GroupId = group.Id, UserId = owner.Id, Role = GroupRole.Owner, CreatedAt = now, UpdatedAt = now });
            dbContext.GroupMembers.Add(new GroupMember { Id = Guid.NewGuid(), GroupId = group.Id, UserId = otherUser.Id, Role = GroupRole.Member, CreatedAt = now, UpdatedAt = now });
            var manifest = new VaultManifest { ManifestId = Guid.NewGuid(), OwnerGroupId = group.Id, StorageFormat = VaultManifestBase.ManifestStorageFormat, RevisionNumber = 1, CreatedAt = now, UpdatedAt = now };
            dbContext.VaultManifests.Add(manifest);
            var key = new VaultManifestDeliveryKey { Id = Guid.NewGuid(), VaultManifestId = manifest.ManifestId, Algorithm = VaultKeyAlgorithm.RsaOaepSha256, PublicKey = SmtpServerTests.PublicKey, IsPrimary = true, CreatedAt = now, UpdatedAt = now };
            dbContext.VaultManifestDeliveryKeys.Add(key);
            await dbContext.SaveChangesAsync();
            sharedManifestId = manifest.ManifestId;
            sharedKeyId = key.Id;
        }

        var pool = _testHost.Services.GetRequiredService<PhoneNumberPoolService>();
        var assigned = await pool.AssignToVaultAsync(number.Id, sharedManifestId);
        var missingVault = await pool.AssignToVaultAsync(number.Id, Guid.NewGuid());
        var ingested = await Ingest(new InboundSms("SM1", "+15550000001", "+15557654321", "shared code 123456"));

        await using var verifyContext = await _testHostBuilder.GetDbContextAsync();
        var storedNumber = await verifyContext.PhoneNumbers.SingleAsync();
        var message = await verifyContext.SmsMessages.Include(m => m.DecryptionKeys).SingleAsync();
        Assert.Multiple(() =>
        {
            Assert.That(assigned, Is.EqualTo(PhoneNumberAssignResult.Assigned));
            Assert.That(missingVault, Is.EqualTo(PhoneNumberAssignResult.VaultNotFound));
            Assert.That(storedNumber.VaultManifestId, Is.EqualTo(sharedManifestId));
            Assert.That(ingested, Is.EqualTo(SmsIngestResult.Stored));
            Assert.That(message.DecryptionKeys.Select(k => k.VaultManifestDeliveryKeyId), Is.EqualTo(new[] { sharedKeyId }));
        });
    }

    private static PhoneNumber CreateNumber(string number, PhoneNumberState state, Guid? manifestId = null)
    {
        var now = DateTime.UtcNow;
        return new PhoneNumber
        {
            Id = Guid.NewGuid(),
            Number = number,
            Provider = FakeSmsProvider.ProviderName,
            ProviderNumberId = "PN" + number,
            State = state,
            VaultManifestId = manifestId,
            AssignedAt = manifestId is null ? null : now,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    private async Task<(AliasVaultUser User, VaultManifestDeliveryKey DeliveryKey, PhoneNumber Number)> SeedAssignedNumberAsync(string number)
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var (user, _, manifest, deliveryKey) = await TestUserSeeder.CreateTestUserAsync(dbContext, "smsuser", "smsuser@example.tld", SmtpServerTests.PublicKey);
        var phoneNumber = CreateNumber(number, PhoneNumberState.Assigned, manifest.ManifestId);
        dbContext.PhoneNumbers.Add(phoneNumber);
        await dbContext.SaveChangesAsync();
        return (user, deliveryKey, phoneNumber);
    }

    private async Task<(AliasVaultUser User, PhoneNumber Number)> SeedUserAndAvailableNumberAsync(string number)
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var (user, _, _, _) = await TestUserSeeder.CreateTestUserAsync(dbContext, "smsuser", "smsuser@example.tld", SmtpServerTests.PublicKey);
        var phoneNumber = CreateNumber(number, PhoneNumberState.Available);
        dbContext.PhoneNumbers.Add(phoneNumber);
        await dbContext.SaveChangesAsync();
        return (user, phoneNumber);
    }

    private async Task DeleteManifestAsync(Guid manifestId)
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        await dbContext.VaultManifests.Where(m => m.ManifestId == manifestId).ExecuteDeleteAsync();
    }

    private Task<SmsIngestResult> Ingest(InboundSms message) => _testHost.Services.GetRequiredService<SmsIngestService>().IngestAsync(FakeSmsProvider.ProviderName, message);
}
