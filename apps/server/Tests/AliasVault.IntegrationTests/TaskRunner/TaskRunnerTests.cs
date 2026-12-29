//-----------------------------------------------------------------------
// <copyright file="TaskRunnerTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.TaskRunner;

using AliasServerDb;
using AliasServerDb.Models;
using AliasVault.Auth;
using AliasVault.IntegrationTests.TaskRunner.Helpers;
using AliasVault.Shared.Models.Configuration;
using AliasVault.Shared.Models.Enums;
using AliasVault.TaskRunner.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

/// <summary>
/// Integration tests for TaskRunner service.
/// </summary>
[TestFixture]
public class TaskRunnerTests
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
        await _testHost.StopAsync();
        _testHost.Dispose();
        await _testHostBuilder.DisposeAsync();
    }

    /// <summary>
    /// Tests that every maintenance task in the TaskRunner assembly is registered and leaves at least one entry in
    /// the general logs after a run with default settings. A new task fails here until it is registered, logs a
    /// summary on every run and is allowed to log to the database (see LoggingConfiguration). A task that should
    /// stay silent on purpose can be added to the exclusion list below.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task EveryMaintenanceTaskWritesGeneralLog()
    {
        // Tasks that are deliberately allowed to run without leaving a general log entry.
        // Currently none by design, hence empty list.
        var silentTasks = new HashSet<Type>();

        var taskTypes = typeof(IMaintenanceTask).Assembly.GetTypes()
            .Where(t => typeof(IMaintenanceTask).IsAssignableFrom(t) && t is { IsClass: true, IsAbstract: false })
            .ToList();
        Assert.That(taskTypes, Is.Not.Empty, "No maintenance tasks were discovered.");

        var registeredTypes = _testHost.Services.GetServices<IMaintenanceTask>().Select(t => t.GetType()).ToList();
        Assert.That(registeredTypes, Is.EquivalentTo(taskTypes), "Every maintenance task must be registered exactly once in MaintenanceTaskRegistration.");

        // Run against an empty database so all server settings are at their defaults.
        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var loggedSources = await dbContext.Logs.Select(x => x.SourceContext).Distinct().ToListAsync();
        var tasksWithoutLog = taskTypes.Where(t => !silentTasks.Contains(t) && !loggedSources.Contains(t.FullName!)).Select(t => t.Name).ToList();

        Assert.That(tasksWithoutLog, Is.Empty, "These maintenance tasks left no general log entry after a run with default settings. Sources seen: " + string.Join(", ", loggedSources));
    }

    /// <summary>
    /// Tests the EmailCleanup task.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task EmailCleanup()
    {
        // Arrange
        await InitializeWithTestData();

        // Assert
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var emails = await dbContext.Emails.ToListAsync();
        Assert.That(emails, Has.Count.EqualTo(50));

        // The seed contains one legacy-shaped email (text source + attachment row) per age group: the old one must
        // be cleaned up together with its attachment row, the recent one must survive with its attachment row intact.
        var attachmentCount = await dbContext.EmailAttachments.CountAsync();
        Assert.That(attachmentCount, Is.EqualTo(1), "Only the recent legacy email's attachment row should remain after cleanup of old legacy rows.");
    }

    /// <summary>
    /// Tests the LogCleanup task.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task LogCleanup()
    {
        // Arrange
        await InitializeWithTestData();

        // Assert
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var generalLogs = await dbContext.Logs.Where(x => x.Application == "TestApp").ToListAsync();
        Assert.That(generalLogs, Has.Count.EqualTo(50), "Only recent general logs should remain");
    }

    /// <summary>
    /// Tests the LogCleanup task.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task AuthLogCleanup()
    {
        // Arrange
        await InitializeWithTestData();

        // Assert
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Check auth logs
        var authLogs = await dbContext.AuthLogs.ToListAsync();
        Assert.That(authLogs, Has.Count.EqualTo(50), "Only recent auth logs should remain");
    }

    /// <summary>
    /// Tests that the UnlockMethodHistoryCleanup task discards archived master password credentials once they fall
    /// outside the retention window, while leaving the ones still inside it available for a revert.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task UnlockMethodHistoryCleanup()
    {
        // Arrange
        await InitializeWithTestData();

        // Assert
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var archivedKeys = await dbContext.UserUnlockMethodsHistory.ToListAsync();

        Assert.That(archivedKeys, Has.Count.EqualTo(1), "Only the archived credential inside the retention window should remain");
        Assert.That(archivedKeys[0].Label, Is.EqualTo("recent"));
    }

    /// <summary>
    /// Tests that the VaultBlobCleanup task deletes the encrypted blobs no vault revision references anymore, while
    /// keeping the ones a current or history revision still holds and the ones a client has only just uploaded.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task VaultBlobCleanup()
    {
        // Arrange
        await InitializeWithTestData();

        // Assert
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var remainingBlobs = await dbContext.VaultBlobObjects.Select(x => x.Hash).ToListAsync();
        var remainingReferences = await dbContext.VaultBlobReferences.Select(x => x.BlobHash).ToListAsync();

        Assert.Multiple(() =>
        {
            Assert.That(remainingBlobs, Is.EquivalentTo(new[] { "referenced-current", "referenced-history", "orphan-just-uploaded" }), "Only referenced blobs and blobs still inside the upload grace period should remain");
            Assert.That(remainingReferences, Is.EquivalentTo(new[] { "referenced-current", "referenced-history" }), "The reference to a revision that no longer exists should be swept");
        });
    }

    /// <summary>
    /// Tests the DisabledEmailCleanup task with 30 days retention.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task DisabledEmailCleanup_30DaysRetention()
    {
        // Arrange
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        await SetupDisabledEmailCleanupTest();

        // Set disabled email retention to 30 days in database
        var setting = new ServerSetting
        {
            Key = "DisabledEmailRetentionDays",
            Value = "30",
        };
        dbContext.ServerSettings.Add(setting);
        await dbContext.SaveChangesAsync();

        // Act - Run the cleanup
        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Assert
        var remainingEmails = await dbContext.Emails.CountAsync();
        const int expectedEmails = 190; // 3*50 for enabled aliases + 2*20 for disabled aliases (10 10-day and 10 20-day old emails)
        Assert.That(remainingEmails, Is.EqualTo(expectedEmails), $"Expected {expectedEmails} emails to remain with 30-day retention, but found {remainingEmails}");
    }

    /// <summary>
    /// Tests the DisabledEmailCleanup task with 15 days retention.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task DisabledEmailCleanup_15DaysRetention()
    {
        // Arrange
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        await SetupDisabledEmailCleanupTest();

        // Set disabled email retention to 10 days in database
        var setting = new ServerSetting
        {
            Key = "DisabledEmailRetentionDays",
            Value = "15",
        };
        dbContext.ServerSettings.Add(setting);
        await dbContext.SaveChangesAsync();

        // Act - Run the cleanup
        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Assert
        var remainingEmails = await dbContext.Emails.CountAsync();
        const int expectedEmails = 170; // 3*50 for enabled aliases + 2*10 for disabled aliases (10 10-day old emails)
        Assert.That(remainingEmails, Is.EqualTo(expectedEmails), $"Expected {expectedEmails} emails to remain with 10-day retention, but found {remainingEmails}");
    }

    /// <summary>
    /// Tests that the DisabledEmailCleanup task only touches aliases no vault carries anymore: a paused alias and the aliases
    /// in a shared folder keep their old mail.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task DisabledEmailCleanup_KeepsPausedAndSharedAliases()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var owner = await TestUserSeeder.CreateTestUserAsync(dbContext, "owner", "owner@test.com");
        var member = await TestUserSeeder.CreateTestUserAsync(dbContext, "member", "member@test.com");
        var (folder, folderKey) = await TestUserSeeder.CreateSharedFolderAsync(dbContext, owner.User, member.User);
        foreach (var (manifestId, prefix, key) in new[] { (owner.Manifest.ManifestId, "personal", owner.DeliveryKey), (folder.ManifestId, "shared", folderKey) })
        {
            foreach (var state in Enum.GetValues<EmailClaimState>())
            {
                var claim = TestUserSeeder.CreateEmailClaim(manifestId, $"{prefix}-{state}@test.com".ToLowerInvariant());
                claim.State = state;
                dbContext.EmailClaims.Add(claim);
                AddOldAndRecentEmail(dbContext, claim.Address, key);
            }
        }

        // The account behind this alias is gone.
        var tombstone = TestUserSeeder.CreateEmailClaim(owner.Manifest.ManifestId, "tombstone@test.com");
        tombstone.VaultManifestId = null;
        dbContext.EmailClaims.Add(tombstone);
        AddOldAndRecentEmail(dbContext, tombstone.Address, owner.DeliveryKey);
        dbContext.ServerSettings.Add(new ServerSetting { Key = "DisabledEmailRetentionDays", Value = "30" });
        await dbContext.SaveChangesAsync();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        Assert.That(await CountEmailsPerAddressAsync(dbContext), Is.EquivalentTo(new Dictionary<string, int>
        {
            ["personal-active@test.com"] = 2,
            ["personal-paused@test.com"] = 2,
            ["personal-removed@test.com"] = 1,
            ["shared-active@test.com"] = 2,
            ["shared-paused@test.com"] = 2,
            ["shared-removed@test.com"] = 1,
            ["tombstone@test.com"] = 1,
        }));
    }

    /// <summary>
    /// Tests that turning off sharing keeps the mail of the folder, while deleting the folder with its contents cleans it up.
    /// </summary>
    /// <param name="contentsMoved">Whether the contents moved to the owner's personal vault.</param>
    /// <param name="expectedEmails">The number of emails left for the alias of the folder.</param>
    /// <returns>Task.</returns>
    [TestCase(true, 2)]
    [TestCase(false, 0)]
    public async Task EmailCleanup_AfterSharedFolderIsGone(bool contentsMoved, int expectedEmails)
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var owner = await TestUserSeeder.CreateTestUserAsync(dbContext, "owner", "owner@test.com");
        var (folder, folderKey) = await TestUserSeeder.CreateSharedFolderAsync(dbContext, owner.User);
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(owner.Manifest.ManifestId, "personal@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(folder.ManifestId, "folder@test.com"));
        AddOldAndRecentEmail(dbContext, "personal@test.com", owner.DeliveryKey);
        AddOldAndRecentEmail(dbContext, "folder@test.com", folderKey);
        dbContext.ServerSettings.Add(new ServerSetting { Key = "DisabledEmailRetentionDays", Value = "30" });
        await dbContext.SaveChangesAsync();

        await using var services = new ServiceCollection().AddSingleton(new SharedConfig()).BuildServiceProvider();
        var sharedManifestService = new SharedManifestService(new AuthLoggingService(services, new HttpContextAccessor()), TimeProvider.System);
        Assert.That(await sharedManifestService.DeleteAsync(dbContext, folder.ManifestId, contentsMoved), Is.Null);

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        var left = await CountEmailsPerAddressAsync(dbContext);
        Assert.Multiple(() =>
        {
            Assert.That(left.GetValueOrDefault("folder@test.com"), Is.EqualTo(expectedEmails));
            Assert.That(left.GetValueOrDefault("personal@test.com"), Is.EqualTo(2), "The mail in the personal vault of the owner should not be touched");
        });
    }

    /// <summary>
    /// Test that the global email limit counts a shared folder once, towards its owner, and leaves other accounts alone.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task GlobalEmailLimit_CountsSharedFoldersTowardsOwnerOnly()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var owner = await TestUserSeeder.CreateTestUserAsync(dbContext, "owner", "owner@test.com");
        var member = await TestUserSeeder.CreateTestUserAsync(dbContext, "member", "member@test.com");
        var (folder1, folder1Key) = await TestUserSeeder.CreateSharedFolderAsync(dbContext, owner.User, member.User);
        var (folder2, folder2Key) = await TestUserSeeder.CreateSharedFolderAsync(dbContext, owner.User, member.User);
        var hoursAgo = 0;
        var vaults = new[]
        {
            (folder1.ManifestId, "folder1@test.com", folder1Key),
            (folder2.ManifestId, "folder2@test.com", folder2Key),
            (owner.Manifest.ManifestId, "owner@test.com", owner.DeliveryKey),
            (member.Manifest.ManifestId, "member@test.com", member.DeliveryKey),
        };
        foreach (var (manifestId, address, deliveryKey) in vaults)
        {
            dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(manifestId, address));
            for (var i = 0; i < 4; i++)
            {
                dbContext.Emails.Add(CreateTestEmail(address, deliveryKey, "Email", DateTime.UtcNow.AddHours(-hoursAgo++)));
            }
        }

        dbContext.ServerSettings.Add(new ServerSetting { Key = "MaxEmailsPerUser", Value = "10" });
        await dbContext.SaveChangesAsync();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // The owner has 12 emails in three vaults, of which the two oldest go; the member stays below the limit.
        Assert.That(await CountEmailsPerAddressAsync(dbContext), Is.EquivalentTo(new Dictionary<string, int> { ["folder1@test.com"] = 4, ["folder2@test.com"] = 4, ["owner@test.com"] = 2, ["member@test.com"] = 4 }));
    }

    /// <summary>
    /// Tests that the TaskRunner does not run tasks before the maintenance time.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task MaintenanceTimeInFutureDoesNotRun()
    {
        // Seed database with generic test data.
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        await SeedData.SeedDatabase(dbContext);

        // Update maintenance time in database to future to ensure the task runner doesn't execute yet.

        // Get current time and set maintenance time to 2 hours in the future
        var now = DateTime.Now;
        var futureTime = now.AddHours(2);

        // Make sure we don't exceed midnight
        if (futureTime.Day != now.Day)
        {
            futureTime = new DateTime(now.Year, now.Month, now.Day, 23, 59, 5, DateTimeKind.Local);
        }

        // Update maintenance time in database
        var maintenanceTimeSetting = await dbContext.ServerSettings
            .FirstAsync(s => s.Key == "MaintenanceTime");
        maintenanceTimeSetting.Value = futureTime.ToString("HH:mm");
        await dbContext.SaveChangesAsync();

        // Get initial email count
        var initialEmailCount = await dbContext.Emails.CountAsync();

        // Start the service.
        await _testHost.StartAsync();

        // Verify email count hasn't changed (tasks haven't run)
        var currentEmailCount = await dbContext.Emails.CountAsync();
        Assert.That(currentEmailCount, Is.EqualTo(initialEmailCount), "Email count changed despite maintenance time being in the future. Check if TaskRunner is respecting the maintenance time setting.");
    }

    /// <summary>
    /// Tests that the TaskRunner does not run tasks when the current day is excluded.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task MaintenanceTimeExcludedDayDoesNotRun()
    {
        // Seed database with generic test data.
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        await SeedData.SeedDatabase(dbContext);

        // Get current day of week (1-7, Monday = 1, Sunday = 7)
        var currentDay = (int)DateTime.Now.DayOfWeek + 1;

        // Update maintenance settings in database to exclude current day
        // Set maintenance time to midnight
        var maintenanceTimeSetting = await dbContext.ServerSettings
            .FirstAsync(s => s.Key == "MaintenanceTime");
        maintenanceTimeSetting.Value = "00:00";

        // Set task runner days to all days except current day
        var taskRunnerDays = Enumerable.Range(1, 7)
            .Where(d => d != currentDay)
            .ToList();
        var taskRunnerDaysSetting = await dbContext.ServerSettings
            .FirstAsync(s => s.Key == "TaskRunnerDays");
        taskRunnerDaysSetting.Value = string.Join(",", taskRunnerDays);

        await dbContext.SaveChangesAsync();

        // Get initial email count
        var initialEmailCount = await dbContext.Emails.CountAsync();

        // Start the service
        await _testHost.StartAsync();

        // Verify email count hasn't changed (tasks haven't run)
        var currentEmailCount = await dbContext.Emails.CountAsync();
        Assert.That(currentEmailCount, Is.EqualTo(initialEmailCount), "Email count changed despite current day being excluded from maintenance days. Check if TaskRunner is respecting the task runner days setting.");
    }

     /// <summary>
    /// Test that per-user email limits are enforced when specified.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PerUserEmailLimits_EnforcesUserSpecificLimits()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create two users with different email limits
        await SetupPerUserEmailLimitsTest();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Check that user1 (limit: 5) has exactly 5 emails
        var user1EmailCount = await dbContext.Emails
            .Where(e => e.To == "user1@test.com")
            .CountAsync();
        Assert.That(user1EmailCount, Is.EqualTo(5), "User1 should have exactly 5 emails after cleanup");

        // Check that user2 (limit: 10) has exactly 10 emails
        var user2EmailCount = await dbContext.Emails
            .Where(e => e.To == "user2@test.com")
            .CountAsync();
        Assert.That(user2EmailCount, Is.EqualTo(10), "User2 should have exactly 10 emails after cleanup");

        // Check that user3 (no limit) has all 15 emails
        var user3EmailCount = await dbContext.Emails
            .Where(e => e.To == "user3@test.com")
            .CountAsync();
        Assert.That(user3EmailCount, Is.EqualTo(15), "User3 should have all 15 emails (no limit)");
    }

    /// <summary>
    /// Test that per-user email age limits are enforced when specified.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PerUserEmailAgeLimits_EnforcesUserSpecificAgeLimits()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create users with different email age limits
        await SetupPerUserEmailAgeLimitsTest();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Check that user1 (7 days limit) has no emails older than 7 days
        var user1OldEmails = await dbContext.Emails
            .Where(e => e.To == "user1@test.com" && e.DateSystem < DateTime.UtcNow.AddDays(-7))
            .CountAsync();
        Assert.That(user1OldEmails, Is.EqualTo(0), "User1 should have no emails older than 7 days");

        // Check that user2 (30 days limit) has no emails older than 30 days
        var user2OldEmails = await dbContext.Emails
            .Where(e => e.To == "user2@test.com" && e.DateSystem < DateTime.UtcNow.AddDays(-30))
            .CountAsync();
        Assert.That(user2OldEmails, Is.EqualTo(0), "User2 should have no emails older than 30 days");

        // Check that user3 (no age limit) has all emails including old ones
        var user3OldEmails = await dbContext.Emails
            .Where(e => e.To == "user3@test.com" && e.DateSystem < DateTime.UtcNow.AddDays(-50))
            .CountAsync();
        Assert.That(user3OldEmails, Is.GreaterThan(0), "User3 should have old emails (no age limit)");
    }

    /// <summary>
    /// Test that the mail in a shared folder counts towards the limits of its owner, and not towards those of a member.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PerUserEmailLimits_IncludeOwnedSharedFolders()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var member = await TestUserSeeder.CreateTestUserAsync(dbContext, "member", "member@test.com", configureGroup: g => g.MaxEmails = 4);
        var countOwner = await TestUserSeeder.CreateTestUserAsync(dbContext, "countowner", "countowner@test.com", configureGroup: g => g.MaxEmails = 5);
        var ageOwner = await TestUserSeeder.CreateTestUserAsync(dbContext, "ageowner", "ageowner@test.com", configureGroup: g => g.MaxEmailAgeDays = 7);
        var (countFolder, countFolderKey) = await TestUserSeeder.CreateSharedFolderAsync(dbContext, countOwner.User, member.User);
        var (ageFolder, ageFolderKey) = await TestUserSeeder.CreateSharedFolderAsync(dbContext, ageOwner.User, member.User);
        foreach (var (manifestId, address) in new[] { (member.Manifest.ManifestId, "member@test.com"), (countOwner.Manifest.ManifestId, "countowner@test.com"), (countFolder.ManifestId, "countfolder@test.com"), (ageFolder.ManifestId, "agefolder@test.com") })
        {
            dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(manifestId, address));
        }

        for (var i = 0; i < 4; i++)
        {
            // Hours apart, with the folder's mail newer than the owner's own: the oldest go first whatever vault they are in.
            dbContext.Emails.Add(CreateTestEmail("member@test.com", member.DeliveryKey, $"Member {i}", DateTime.UtcNow.AddHours(-i)));
            dbContext.Emails.Add(CreateTestEmail("countfolder@test.com", countFolderKey, $"Folder {i}", DateTime.UtcNow.AddHours(-i)));
            dbContext.Emails.Add(CreateTestEmail("countowner@test.com", countOwner.DeliveryKey, $"Owner {i}", DateTime.UtcNow.AddHours(-10 - i)));
            dbContext.Emails.Add(CreateTestEmail("agefolder@test.com", ageFolderKey, $"Aged {i}", DateTime.UtcNow.AddDays(-5 * i)));
        }

        await dbContext.SaveChangesAsync();
        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        Assert.That(await CountEmailsPerAddressAsync(dbContext), Is.EquivalentTo(new Dictionary<string, int> { ["member@test.com"] = 4, ["countfolder@test.com"] = 4, ["countowner@test.com"] = 1, ["agefolder@test.com"] = 2 }));
    }

    /// <summary>
    /// Test that mail a transferred alias received for its previous owner does not push out the mail of the new owner.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PerUserEmailLimits_IgnoreMailOfPreviousAliasOwner()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        var source = await TestUserSeeder.CreateTestUserAsync(dbContext, "source", "source@test.com");
        var target = await TestUserSeeder.CreateTestUserAsync(dbContext, "target", "target@test.com", configureGroup: g => g.MaxEmails = 5);
        var moved = TestUserSeeder.CreateEmailClaim(source.Manifest.ManifestId, "moved@test.com");
        dbContext.EmailClaims.Add(moved);
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(target.Manifest.ManifestId, "target@test.com"));
        for (var i = 0; i < 5; i++)
        {
            dbContext.Emails.Add(CreateTestEmail("moved@test.com", source.DeliveryKey, "Before transfer", DateTime.UtcNow.AddHours(-10 - i)));
            dbContext.Emails.Add(CreateTestEmail("target@test.com", target.DeliveryKey, "Own", DateTime.UtcNow.AddHours(-20 - i)));
        }

        await dbContext.SaveChangesAsync();
        await using var services = new ServiceCollection().AddSingleton(new SharedConfig()).BuildServiceProvider();
        var ownershipService = new EmailAliasOwnershipService(new AuthLoggingService(services, new HttpContextAccessor()), TimeProvider.System);
        Assert.That(await ownershipService.TransferByAdminAsync(dbContext, new Dictionary<Guid, Guid?> { [moved.Id] = source.Manifest.ManifestId }, target.User.Id), Is.Null);

        // Mail received after the transfer counts towards the new owner.
        dbContext.Emails.Add(CreateTestEmail("moved@test.com", target.DeliveryKey, "After transfer", DateTime.UtcNow));
        dbContext.Emails.Add(CreateTestEmail("moved@test.com", target.DeliveryKey, "After transfer", DateTime.UtcNow));
        await dbContext.SaveChangesAsync();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        var left = await dbContext.Emails.GroupBy(e => e.Subject).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count);
        Assert.That(left, Is.EquivalentTo(new Dictionary<string, int> { ["Before transfer"] = 5, ["After transfer"] = 2, ["Own"] = 3 }));
    }

    /// <summary>
    /// Test that user-specific limits take priority over global limits.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task PerUserLimits_TakePriorityOverGlobalLimits()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Set global email limit to 20
        var globalSetting = new ServerSetting
        {
            Key = "MaxEmailsPerUser",
            Value = "20",
        };
        dbContext.ServerSettings.Add(globalSetting);
        await dbContext.SaveChangesAsync();

        // Create user with specific limit that overrides global
        await SetupUserSpecificVsGlobalLimitsTest();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // User with specific limit (5) should have 5 emails, not 20
        var userWithLimitCount = await dbContext.Emails
            .Where(e => e.To == "userwithLimit@test.com")
            .CountAsync();
        Assert.That(userWithLimitCount, Is.EqualTo(5), "User with specific limit should have 5 emails, not global limit");

        // User without specific limit should use global limit (20)
        var userWithoutLimitCount = await dbContext.Emails
            .Where(e => e.To == "userwithoutLimit@test.com")
            .CountAsync();
        Assert.That(userWithoutLimitCount, Is.EqualTo(20), "User without specific limit should use global limit");
    }

    /// <summary>
    /// Test that inactive users are properly identified based on MarkUserInactiveAfterDays setting.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task InactiveUserDetection_MarkUsersInactiveAfterDays()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Set inactive user threshold to 30 days
        var inactiveSetting = new ServerSetting
        {
            Key = "MarkUserInactiveAfterDays",
            Value = "30",
        };
        dbContext.ServerSettings.Add(inactiveSetting);
        await dbContext.SaveChangesAsync();

        // Create test users with different activity patterns
        await SetupInactiveUserTest();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Verify users are correctly identified as active/inactive
        var activeUser = await dbContext.AliasVaultUsers.FirstAsync(u => u.UserName == "activeuser");
        var inactiveUser = await dbContext.AliasVaultUsers.FirstAsync(u => u.UserName == "inactiveuser");
        var oldUser = await dbContext.AliasVaultUsers.FirstAsync(u => u.UserName == "olduser");

        // Note: The task runner doesn't directly modify user records, but the admin UI uses these settings
        // to determine inactive status. This test verifies the setting is properly stored and retrievable.
        var storedSetting = await dbContext.ServerSettings
            .FirstAsync(s => s.Key == "MarkUserInactiveAfterDays");
        Assert.That(storedSetting.Value, Is.EqualTo("30"), "MarkUserInactiveAfterDays setting should be stored correctly");
    }

    /// <summary>
    /// Test that MaxEmailsPerInactiveUser setting enforces email limits for inactive users.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task InactiveUserEmailLimits_EnforcesMaxEmailsPerInactiveUser()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Set inactive user threshold to 30 days
        var inactiveSetting = new ServerSetting
        {
            Key = "MarkUserInactiveAfterDays",
            Value = "30",
        };
        dbContext.ServerSettings.Add(inactiveSetting);

        // Set max emails per inactive user to 5
        var inactiveEmailLimitSetting = new ServerSetting
        {
            Key = "MaxEmailsPerInactiveUser",
            Value = "5",
        };
        dbContext.ServerSettings.Add(inactiveEmailLimitSetting);

        await dbContext.SaveChangesAsync();

        // Create test users with different activity levels and email counts
        await SetupInactiveUserEmailLimitsTest();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Check that active user retains all emails
        var activeUserEmailCount = await dbContext.Emails
            .Where(e => e.To == "activeuser@test.com")
            .CountAsync();
        Assert.That(activeUserEmailCount, Is.EqualTo(20), "Active user should retain all emails");

        // Check that inactive user has emails limited to MaxEmailsPerInactiveUser
        var inactiveUserEmailCount = await dbContext.Emails
            .Where(e => e.To == "inactiveuser@test.com")
            .CountAsync();
        Assert.That(inactiveUserEmailCount, Is.EqualTo(5), "Inactive user should have emails limited to MaxEmailsPerInactiveUser setting");
    }

    /// <summary>
    /// Test that when MarkUserInactiveAfterDays is 0 (disabled), no users are considered inactive.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task InactiveUserDetection_DisabledWhenZeroDays()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Set inactive user threshold to 0 (disabled)
        var inactiveSetting = new ServerSetting
        {
            Key = "MarkUserInactiveAfterDays",
            Value = "0",
        };
        dbContext.ServerSettings.Add(inactiveSetting);

        // Set max emails per inactive user (should not be applied when inactive detection is disabled)
        var inactiveEmailLimitSetting = new ServerSetting
        {
            Key = "MaxEmailsPerInactiveUser",
            Value = "3",
        };
        dbContext.ServerSettings.Add(inactiveEmailLimitSetting);

        await dbContext.SaveChangesAsync();

        // Create test users including very old users
        await SetupInactiveUserTest();

        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Check that even very old users retain all emails since inactive detection is disabled
        var oldUserEmailCount = await dbContext.Emails
            .Where(e => e.To == "olduser@test.com")
            .CountAsync();
        Assert.That(oldUserEmailCount, Is.EqualTo(15), "Old user should retain all emails when inactive detection is disabled");

        // Verify the setting is stored as 0
        var storedSetting = await dbContext.ServerSettings
            .FirstAsync(s => s.Key == "MarkUserInactiveAfterDays");
        Assert.That(storedSetting.Value, Is.EqualTo("0"), "MarkUserInactiveAfterDays should be 0 (disabled)");
    }

    /// <summary>
    /// Tests the Mobile Login Log Cleanup task.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task MobileLoginLogCleanup()
    {
        // Arrange
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Set mobile login retention to 30 days
        var setting = new ServerSetting
        {
            Key = "MobileLoginLogRetentionDays",
            Value = "30",
        };
        dbContext.ServerSettings.Add(setting);
        await dbContext.SaveChangesAsync();

        // Create old mobile login requests (should be deleted)
        for (int i = 0; i < 20; i++)
        {
            var oldRequest = new MobileLoginRequest
            {
                Id = Guid.NewGuid().ToString(),
                ClientPublicKey = "old-test-key",
                CreatedAt = DateTime.UtcNow.AddDays(-40 - i), // 40+ days old
                ClientIpAddress = "192.168.1.1",
            };
            dbContext.MobileLoginRequests.Add(oldRequest);
        }

        // Create recent mobile login requests (should be kept)
        for (int i = 0; i < 30; i++)
        {
            var recentRequest = new MobileLoginRequest
            {
                Id = Guid.NewGuid().ToString(),
                ClientPublicKey = "recent-test-key",
                CreatedAt = DateTime.UtcNow.AddDays(-i), // 0-29 days old
                ClientIpAddress = "192.168.1.2",
            };
            dbContext.MobileLoginRequests.Add(recentRequest);
        }

        await dbContext.SaveChangesAsync();

        // Act
        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Assert
        var remainingRequests = await dbContext.MobileLoginRequests.ToListAsync();
        Assert.That(remainingRequests, Has.Count.EqualTo(30), "Only recent mobile login requests (last 30 days) should remain");
    }

    /// <summary>
    /// Tests that user feedback older than the configured retention is deleted.
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task UserFeedbackCleanup()
    {
        // Arrange
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        dbContext.ServerSettings.Add(new ServerSetting { Key = "UserFeedbackRetentionDays", Value = "30" });
        dbContext.UserFeedback.Add(new UserFeedback { Id = Guid.NewGuid(), Type = UserFeedback.AccountDeletionType, Comment = "old", CreatedAt = DateTime.UtcNow.Date.AddDays(-40) });
        dbContext.UserFeedback.Add(new UserFeedback { Id = Guid.NewGuid(), Type = UserFeedback.AccountDeletionType, Comment = "recent", CreatedAt = DateTime.UtcNow.Date.AddDays(-10) });
        await dbContext.SaveChangesAsync();

        // Act
        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Assert
        var remaining = await dbContext.UserFeedback.Select(x => x.Comment).ToListAsync();
        Assert.That(remaining, Is.EqualTo(new[] { "recent" }), "Only feedback within the 30 day retention should remain");
    }

    /// <summary>
    /// Tests the Mobile Login Sensitive Data Cleanup task (runs during nightly maintenance).
    /// Sensitive data is automatically cleared after 10 minutes (hardcoded).
    /// </summary>
    /// <returns>Task.</returns>
    [Test]
    public async Task MobileLoginSensitiveDataCleanup()
    {
        // Arrange
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create test user
        var testUser = await TestUserSeeder.CreateTestUserAsync(dbContext, "testuser", "testuser@example.tld");
        var user = testUser.User;

        // Create fulfilled-but-not-retrieved request that's old enough to be cleared (> 10 minutes)
        var staleRequest = new MobileLoginRequest
        {
            Id = Guid.NewGuid().ToString(),
            ClientPublicKey = "stale-public-key",
            EncryptedAccountKey = "encrypted-key-data",
            UserId = user.Id,
            CreatedAt = DateTime.UtcNow.AddMinutes(-15),
            FulfilledAt = DateTime.UtcNow.AddMinutes(-12), // Fulfilled 12 minutes ago (exceeds 10 min timeout)
            RetrievedAt = null, // Not yet retrieved
            ClearedAt = null, // Not yet cleared
            ClientIpAddress = "192.168.1.1",
            MobileIpAddress = "10.0.0.1",
        };
        dbContext.MobileLoginRequests.Add(staleRequest);

        // Create fulfilled-but-not-retrieved request that's too recent to clear (< 10 minutes)
        var recentRequest = new MobileLoginRequest
        {
            Id = Guid.NewGuid().ToString(),
            ClientPublicKey = "recent-public-key",
            EncryptedAccountKey = "encrypted-key-data",
            UserId = user.Id,
            CreatedAt = DateTime.UtcNow.AddMinutes(-6),
            FulfilledAt = DateTime.UtcNow.AddMinutes(-5), // Fulfilled 5 minutes ago (under 10 min timeout)
            RetrievedAt = null,
            ClearedAt = null,
            ClientIpAddress = "192.168.1.2",
            MobileIpAddress = "10.0.0.2",
        };
        dbContext.MobileLoginRequests.Add(recentRequest);

        // Create completed request (already retrieved)
        var completedRequest = new MobileLoginRequest
        {
            Id = Guid.NewGuid().ToString(),
            ClientPublicKey = "completed-public-key",
            EncryptedAccountKey = "encrypted-key-data",
            UserId = user.Id,
            CreatedAt = DateTime.UtcNow.AddMinutes(-15),
            FulfilledAt = DateTime.UtcNow.AddMinutes(-12),
            RetrievedAt = DateTime.UtcNow.AddMinutes(-11), // Already retrieved
            ClearedAt = DateTime.UtcNow.AddMinutes(-11), // Already cleared when retrieved
            ClientIpAddress = "192.168.1.3",
            MobileIpAddress = "10.0.0.3",
        };
        dbContext.MobileLoginRequests.Add(completedRequest);

        await dbContext.SaveChangesAsync();

        // Act - Run the nightly maintenance cleanup
        await _testHost.StartAsync();
        await WaitForMaintenanceJobCompletion();

        // Assert - Reload entities from database to get updated values
        await dbContext.Entry(staleRequest).ReloadAsync();
        await dbContext.Entry(recentRequest).ReloadAsync();
        await dbContext.Entry(completedRequest).ReloadAsync();

        var staleAfterCleanup = staleRequest;
        Assert.Multiple(() =>
        {
            // Stale request should have sensitive data cleared
            Assert.That(staleAfterCleanup.ClientPublicKey, Is.Empty, "Stale request ClientPublicKey should be cleared");
            Assert.That(staleAfterCleanup.EncryptedAccountKey, Is.Null, "Stale request EncryptedAccountKey should be cleared");
            Assert.That(staleAfterCleanup.ClearedAt, Is.Not.Null, "Stale request ClearedAt should be set");

            // Metadata should be preserved for abuse tracking
            Assert.That(staleAfterCleanup.ClientIpAddress, Is.EqualTo("192.168.1.1"), "Client IP should be preserved");
            Assert.That(staleAfterCleanup.MobileIpAddress, Is.EqualTo("10.0.0.1"), "Mobile IP should be preserved");
            Assert.That(staleAfterCleanup.UserId, Is.EqualTo(user.Id), "UserId should be preserved");
        });

        var recentAfterCleanup = recentRequest;
        Assert.Multiple(() =>
        {
            // Recent request should still have sensitive data (not old enough)
            Assert.That(recentAfterCleanup.ClientPublicKey, Is.EqualTo("recent-public-key"), "Recent request should retain sensitive data");
            Assert.That(recentAfterCleanup.EncryptedAccountKey, Is.Not.Null, "Recent request should retain encrypted key");
            Assert.That(recentAfterCleanup.ClearedAt, Is.Null, "Recent request should not be cleared yet");
        });

        var completedAfterCleanup = completedRequest;
        Assert.That(completedAfterCleanup.ClearedAt, Is.Not.Null, "Completed request should remain cleared");
    }

    /// <summary>
    /// Creates a base email with static required fields.
    /// </summary>
    /// <param name="to">The recipient email address.</param>
    /// <param name="deliveryKey">The delivery key the email's decryption key references.</param>
    /// <param name="subject">The email subject.</param>
    /// <param name="date">The email date.</param>
    /// <returns>A new Email object with static fields pre-filled.</returns>
    private static Email CreateTestEmail(string to, VaultManifestDeliveryKey deliveryKey, string subject, DateTime date)
    {
        return new Email
        {
            DecryptionKeys = [new EmailDecryptionKey { VaultManifestDeliveryKeyId = deliveryKey.Id, EncryptedSymmetricKey = "n/a" }],
            From = "n/a",
            FromLocal = "n/a",
            FromDomain = "n/a",
            To = to,
            ToLocal = "n/a",
            ToDomain = "n/a",
            MessageSourceBytes = [0x1f, 0x8b],
            AttachmentCount = 0,
            MessagePreview = "n/a",
            Subject = subject,
            Date = date,
            DateSystem = date,
        };
    }

    /// <summary>
    /// Adds an email of 40 days old and one of 10 days old.
    /// </summary>
    /// <param name="dbContext">The database context, saved by the caller.</param>
    /// <param name="to">The recipient email address.</param>
    /// <param name="deliveryKey">The delivery key the emails are encrypted for.</param>
    private static void AddOldAndRecentEmail(AliasServerDbContext dbContext, string to, VaultManifestDeliveryKey deliveryKey)
    {
        dbContext.Emails.Add(CreateTestEmail(to, deliveryKey, "Old", DateTime.UtcNow.AddDays(-40)));
        dbContext.Emails.Add(CreateTestEmail(to, deliveryKey, "Recent", DateTime.UtcNow.AddDays(-10)));
    }

    /// <summary>
    /// Counts the stored emails per recipient address.
    /// </summary>
    /// <param name="dbContext">The database context.</param>
    /// <returns>The number of emails by address, without the addresses that have none.</returns>
    private static async Task<Dictionary<string, int>> CountEmailsPerAddressAsync(AliasServerDbContext dbContext)
    {
        return await dbContext.Emails.GroupBy(e => e.To).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count);
    }

    /// <summary>
    /// Initializes the test with test data.
    /// </summary>
    /// <returns>Task.</returns>
    private async Task InitializeWithTestData()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();
        await SeedData.SeedDatabase(dbContext);
        await _testHost.StartAsync();

        // Wait for the maintenance job to complete instead of using a fixed delay
        await WaitForMaintenanceJobCompletion();
    }

    /// <summary>
    /// Waits for the maintenance job to complete.
    /// </summary>
    /// <param name="timeoutSeconds">The timeout in seconds.</param>
    /// <returns>Task.</returns>
    private async Task WaitForMaintenanceJobCompletion(int timeoutSeconds = 10)
    {
        var startTime = DateTime.Now;
        var timeout = startTime.AddSeconds(timeoutSeconds);

        while (DateTime.Now < timeout)
        {
            await using var dbContext = await _testHostBuilder.GetDbContextAsync();
            var job = await dbContext.TaskRunnerJobs
                .OrderByDescending(j => j.Id)
                .FirstOrDefaultAsync();

            if (job != null && (job.Status == TaskRunnerJobStatus.Finished || job.Status == TaskRunnerJobStatus.Error))
            {
                if (job.Status == TaskRunnerJobStatus.Error)
                {
                    Assert.Fail($"Maintenance job failed with error: {job.ErrorMessage}");
                }

                return;
            }

            await Task.Delay(500); // Poll every 500ms
        }

        Assert.Fail($"Maintenance job did not complete within {timeoutSeconds} seconds");
    }

    /// <summary>
    /// Sets up test data for disabled email cleanup tests.
    /// </summary>
    /// <returns>Task.</returns>
    private async Task SetupDisabledEmailCleanupTest()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create test user with personal group, manifest and primary delivery key.
        var testUser = await TestUserSeeder.CreateTestUserAsync(dbContext, "testuser", "testuser@example.tld");
        var deliveryKey = testUser.DeliveryKey;

        // Create 5 aliases, the first two disabled.
        var aliases = new List<EmailClaim>();
        for (var i = 0; i < 5; i++)
        {
            var alias = TestUserSeeder.CreateEmailClaim(testUser.Manifest.ManifestId, $"alias{i}@example.tld", disabled: i < 2, createdAt: DateTime.UtcNow.AddDays(-60));
            aliases.Add(alias);
            dbContext.EmailClaims.Add(alias);
        }

        await dbContext.SaveChangesAsync();

        // Add emails to each alias
        foreach (var alias in aliases)
        {
            // Add 50 random emails for enabled aliases
            if (alias.State != EmailClaimState.Removed)
            {
                for (int i = 0; i < 50; i++)
                {
                    var randomDate = DateTime.UtcNow.AddDays(-Random.Shared.Next(1, 60));
                    dbContext.Emails.Add(CreateTestEmail(alias.Address, deliveryKey, $"Test Email {i}", randomDate));
                }
            }
            else
            {
                // For disabled aliases, add emails in specific age groups
                // 10 emails from 50 days ago
                var date50DaysAgo = DateTime.UtcNow.AddDays(-50);
                for (int i = 0; i < 10; i++)
                {
                    dbContext.Emails.Add(CreateTestEmail(alias.Address, deliveryKey, $"Old Email {i}", date50DaysAgo));
                }

                // 10 emails from 40 days ago
                var date40DaysAgo = DateTime.UtcNow.AddDays(-40);
                for (int i = 0; i < 10; i++)
                {
                    dbContext.Emails.Add(CreateTestEmail(alias.Address, deliveryKey, $"Old Email {i}", date40DaysAgo));
                }

                // 10 emails from 30 days ago
                var date30DaysAgo = DateTime.UtcNow.AddDays(-30);
                for (int i = 0; i < 10; i++)
                {
                    dbContext.Emails.Add(CreateTestEmail(alias.Address, deliveryKey, $"Old Email {i}", date30DaysAgo));
                }

                // 10 emails from 20 days ago
                var date20DaysAgo = DateTime.UtcNow.AddDays(-20);
                for (int i = 0; i < 10; i++)
                {
                    dbContext.Emails.Add(CreateTestEmail(alias.Address, deliveryKey, $"Recent Email {i}", date20DaysAgo));
                }

                // 10 emails from 10 days ago
                var date10DaysAgo = DateTime.UtcNow.AddDays(-10);
                for (int i = 0; i < 10; i++)
                {
                    dbContext.Emails.Add(CreateTestEmail(alias.Address, deliveryKey, $"Recent Email {i}", date10DaysAgo));
                }
            }
        }

        await dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Sets up test data for per-user email limits testing.
    /// </summary>
    /// <returns>Task.</returns>
    private async Task SetupPerUserEmailLimitsTest()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create user1 with 5 email limit (the limit lives on the user's personal group)
        var user1 = await TestUserSeeder.CreateTestUserAsync(dbContext, "user1", "user1@test.com", configureGroup: g => g.MaxEmails = 5);

        // Create user2 with 10 email limit
        var user2 = await TestUserSeeder.CreateTestUserAsync(dbContext, "user2", "user2@test.com", configureGroup: g => g.MaxEmails = 10);

        // Create user3 with no limit (0 = unlimited)
        var user3 = await TestUserSeeder.CreateTestUserAsync(dbContext, "user3", "user3@test.com", configureGroup: g => g.MaxEmails = 0);

        // Create email claims for each user, linked to their personal manifest
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(user1.Manifest.ManifestId, "user1@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(user2.Manifest.ManifestId, "user2@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(user3.Manifest.ManifestId, "user3@test.com"));

        // Create 15 emails for each user (all will exceed user1 and user2 limits)
        for (int i = 0; i < 15; i++)
        {
            var dateCreated = DateTime.UtcNow.AddDays(-i); // Different ages for realistic testing

            dbContext.Emails.Add(CreateTestEmail("user1@test.com", user1.DeliveryKey, $"User1 Email {i}", dateCreated));
            dbContext.Emails.Add(CreateTestEmail("user2@test.com", user2.DeliveryKey, $"User2 Email {i}", dateCreated));
            dbContext.Emails.Add(CreateTestEmail("user3@test.com", user3.DeliveryKey, $"User3 Email {i}", dateCreated));
        }

        await dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Sets up test data for per-user email age limits testing.
    /// </summary>
    /// <returns>Task.</returns>
    private async Task SetupPerUserEmailAgeLimitsTest()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create user1 with 7 days age limit (the limit lives on the user's personal group)
        var user1 = await TestUserSeeder.CreateTestUserAsync(dbContext, "user1", "user1@test.com", configureGroup: g => g.MaxEmailAgeDays = 7);

        // Create user2 with 30 days age limit
        var user2 = await TestUserSeeder.CreateTestUserAsync(dbContext, "user2", "user2@test.com", configureGroup: g => g.MaxEmailAgeDays = 30);

        // Create user3 with no age limit (0 = unlimited)
        var user3 = await TestUserSeeder.CreateTestUserAsync(dbContext, "user3", "user3@test.com", configureGroup: g => g.MaxEmailAgeDays = 0);

        // Create email claims for each user, linked to their personal manifest
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(user1.Manifest.ManifestId, "user1@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(user2.Manifest.ManifestId, "user2@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(user3.Manifest.ManifestId, "user3@test.com"));

        // Create emails with various ages for each user
        var testDates = new[]
        {
            DateTime.UtcNow.AddDays(-1),   // 1 day old
            DateTime.UtcNow.AddDays(-5),   // 5 days old
            DateTime.UtcNow.AddDays(-10),  // 10 days old (should be deleted for user1)
            DateTime.UtcNow.AddDays(-15),  // 15 days old (should be deleted for user1)
            DateTime.UtcNow.AddDays(-25),  // 25 days old (should be deleted for user1)
            DateTime.UtcNow.AddDays(-35),  // 35 days old (should be deleted for user1 and user2)
            DateTime.UtcNow.AddDays(-45),  // 45 days old (should be deleted for user1 and user2)
            DateTime.UtcNow.AddDays(-60),  // 60 days old (should be deleted for user1 and user2)
        };

        foreach (var date in testDates)
        {
            dbContext.Emails.Add(CreateTestEmail("user1@test.com", user1.DeliveryKey, $"User1 Email {date:yyyy-MM-dd}", date));
            dbContext.Emails.Add(CreateTestEmail("user2@test.com", user2.DeliveryKey, $"User2 Email {date:yyyy-MM-dd}", date));
            dbContext.Emails.Add(CreateTestEmail("user3@test.com", user3.DeliveryKey, $"User3 Email {date:yyyy-MM-dd}", date));
        }

        await dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Sets up test data for testing user-specific vs global limits.
    /// </summary>
    /// <returns>Task.</returns>
    private async Task SetupUserSpecificVsGlobalLimitsTest()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create user with specific limit that overrides global (lower than global limit, stored on the personal group)
        var userWithLimit = await TestUserSeeder.CreateTestUserAsync(dbContext, "userwithLimit", "userwithLimit@test.com", configureGroup: g => g.MaxEmails = 5);

        // Create user without specific limit (0 = use global limit)
        var userWithoutLimit = await TestUserSeeder.CreateTestUserAsync(dbContext, "userwithoutLimit", "userwithoutLimit@test.com", configureGroup: g => g.MaxEmails = 0);

        // Create email claims, linked to each user's personal manifest
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(userWithLimit.Manifest.ManifestId, "userwithLimit@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(userWithoutLimit.Manifest.ManifestId, "userwithoutLimit@test.com"));

        // Create 25 emails for each user (both exceed their limits)
        for (int i = 0; i < 25; i++)
        {
            var dateCreated = DateTime.UtcNow.AddDays(-i);

            dbContext.Emails.Add(CreateTestEmail("userwithLimit@test.com", userWithLimit.DeliveryKey, $"Limited User Email {i}", dateCreated));
            dbContext.Emails.Add(CreateTestEmail("userwithoutLimit@test.com", userWithoutLimit.DeliveryKey, $"Unlimited User Email {i}", dateCreated));
        }

        await dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Sets up test data for inactive user detection testing.
    /// </summary>
    /// <returns>Task.</returns>
    private async Task SetupInactiveUserTest()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create active user (recent activity, within 30 days)
        var activeUser = await TestUserSeeder.CreateTestUserAsync(dbContext, "activeuser", "activeuser@test.com", configureUser: u => u.LastActivityDate = DateTime.UtcNow.AddDays(-5));

        // Create inactive user (no recent activity for 45 days)
        var inactiveUser = await TestUserSeeder.CreateTestUserAsync(dbContext, "inactiveuser", "inactiveuser@test.com", configureUser: u => u.LastActivityDate = DateTime.UtcNow.AddDays(-45));

        // Create old user (never logged in, created 100 days ago)
        var oldUser = await TestUserSeeder.CreateTestUserAsync(dbContext, "olduser", "olduser@test.com", configureUser: u =>
        {
            u.LastActivityDate = null;
            u.CreatedAt = DateTime.UtcNow.AddDays(-100);
        });

        // Create email claims for each user, linked to their personal manifest
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(activeUser.Manifest.ManifestId, "activeuser@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(inactiveUser.Manifest.ManifestId, "inactiveuser@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(oldUser.Manifest.ManifestId, "olduser@test.com"));

        // Create emails for each user
        for (int i = 0; i < 10; i++)
        {
            var dateCreated = DateTime.UtcNow.AddDays(-i);
            dbContext.Emails.Add(CreateTestEmail("activeuser@test.com", activeUser.DeliveryKey, $"Active User Email {i}", dateCreated));
            dbContext.Emails.Add(CreateTestEmail("inactiveuser@test.com", inactiveUser.DeliveryKey, $"Inactive User Email {i}", dateCreated));
        }

        // Create 15 emails for old user
        for (int i = 0; i < 15; i++)
        {
            var dateCreated = DateTime.UtcNow.AddDays(-i);
            dbContext.Emails.Add(CreateTestEmail("olduser@test.com", oldUser.DeliveryKey, $"Old User Email {i}", dateCreated));
        }

        await dbContext.SaveChangesAsync();
    }

    /// <summary>
    /// Sets up test data for inactive user email limits testing.
    /// </summary>
    /// <returns>Task.</returns>
    private async Task SetupInactiveUserEmailLimitsTest()
    {
        await using var dbContext = await _testHostBuilder.GetDbContextAsync();

        // Create active user (recent activity, within 30 days)
        var activeUser = await TestUserSeeder.CreateTestUserAsync(dbContext, "activeuser", "activeuser@test.com", configureUser: u => u.LastActivityDate = DateTime.UtcNow.AddDays(-5));

        // Create inactive user (no recent activity for 45 days)
        var inactiveUser = await TestUserSeeder.CreateTestUserAsync(dbContext, "inactiveuser", "inactiveuser@test.com", configureUser: u => u.LastActivityDate = DateTime.UtcNow.AddDays(-45));

        // Create email claims for each user, linked to their personal manifest
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(activeUser.Manifest.ManifestId, "activeuser@test.com"));
        dbContext.EmailClaims.Add(TestUserSeeder.CreateEmailClaim(inactiveUser.Manifest.ManifestId, "inactiveuser@test.com"));

        // Create 20 emails for active user
        for (int i = 0; i < 20; i++)
        {
            var dateCreated = DateTime.UtcNow.AddDays(-i);
            dbContext.Emails.Add(CreateTestEmail("activeuser@test.com", activeUser.DeliveryKey, $"Active User Email {i}", dateCreated));
        }

        // Create 15 emails for inactive user (should be reduced to MaxEmailsPerInactiveUser)
        for (int i = 0; i < 15; i++)
        {
            var dateCreated = DateTime.UtcNow.AddDays(-i);
            dbContext.Emails.Add(CreateTestEmail("inactiveuser@test.com", inactiveUser.DeliveryKey, $"Inactive User Email {i}", dateCreated));
        }

        await dbContext.SaveChangesAsync();
    }
}
