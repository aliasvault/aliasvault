//-----------------------------------------------------------------------
// <copyright file="SharedFolderTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.E2ETests.Tests.Admin;

using AliasServerDb;
using AliasServerDb.Abstracts;
using AliasServerDb.Models;
using AliasVault.IntegrationTests;
using AliasVault.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// End-to-end tests for shared folders in the admin.
/// </summary>
[Parallelizable(ParallelScope.Self)]
[Category("AdminTests")]
[TestFixture]
public class SharedFolderTests : AdminPlaywrightTest
{
    /// <summary>
    /// What is in a shared folder counts towards its owner only; deleting the folder hands its aliases to the owner.
    /// </summary>
    /// <returns>Async task.</returns>
    [Test]
    public async Task SharedFolderUsageAndDeletionTest()
    {
        var (owner, _, ownerManifest, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "folder-owner@example.tld", "folder-owner@example.tld");
        var (member, _, _, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "folder-member@example.tld", "folder-member@example.tld");
        var (folder, _) = await TestUserSeeder.CreateSharedFolderAsync(DbContext, owner, member);
        ownerManifest.CredentialsCount = 3;
        folder.CredentialsCount = 40;
        folder.FileSize = 2048;
        var claim = TestUserSeeder.CreateEmailClaim(folder.ManifestId, "in-folder@example.tld");
        DbContext.EmailClaims.Add(claim);
        await DbContext.SaveChangesAsync();
        const string folderName = "Shared folder 1";

        // A newer folder of the same owner gets the next number.
        await TestUserSeeder.CreateSharedFolderAsync(DbContext, owner);

        // The users list and the top lists charge the folder to the owner and nothing to the member.
        await NavigateUsingBlazorRouter("users");
        await WaitForUrlAsync("users", "folder-owner@example.tld");
        await Assertions.Expect(Page.GetByRole(AriaRole.Row).Filter(new() { HasText = "folder-owner@example.tld" })).ToContainTextAsync("43");
        await Assertions.Expect(Page.GetByRole(AriaRole.Row).Filter(new() { HasText = "folder-member@example.tld" })).Not.ToContainTextAsync("40");

        await NavigateUsingBlazorRouter($"users/{owner.Id}");
        await WaitForUrlAsync($"users/{owner.Id}", "of which 40 in shared folders");
        await NavigateUsingBlazorRouter($"users/{member.Id}");
        await WaitForUrlAsync($"users/{member.Id}", "Shared folders (1)");
        await Assertions.Expect(Page.Locator("#shared-folders").GetByText(folderName).First).ToBeHiddenAsync();
        await Page.Locator("#shared-folders summary").ClickAsync();
        await Assertions.Expect(Page.Locator("#shared-folders").GetByRole(AriaRole.Link, new() { Name = folderName }).First).ToBeVisibleAsync();
        await Assertions.Expect(Page.GetByText("in shared folders", new() { Exact = false }).Filter(new() { HasText = "of which" })).ToHaveCountAsync(0);

        // The folder opens from the user page and leads back to its owner, who has both folders.
        await Page.Locator("#shared-folders").GetByRole(AriaRole.Link, new() { Name = folderName }).First.ClickAsync();
        await WaitForUrlAsync($"shared-folders/{folder.ManifestId}", "in-folder@example.tld");
        await Page.Locator("nav ol").GetByRole(AriaRole.Link, new() { Name = "folder-owner@example.tld" }).ClickAsync();
        await WaitForUrlAsync($"users/{owner.Id}", "Shared folders (2)");
        await Page.Locator("#shared-folders summary").ClickAsync();
        await Assertions.Expect(Page.GetByRole(AriaRole.Link, new() { Name = "Shared folder 2" })).ToBeVisibleAsync();
        await Page.Locator("#shared-folders").GetByRole(AriaRole.Link, new() { Name = folderName }).First.ClickAsync();
        await WaitForUrlAsync($"shared-folders/{folder.ManifestId}", "in-folder@example.tld");

        // Going back cancels an open confirmation, which would otherwise act on the page behind it.
        await Page.GetByRole(AriaRole.Button, new() { Name = "Delete folder" }).ClickAsync();
        await Assertions.Expect(Page.Locator("#confirmButton")).ToBeVisibleAsync();
        await Page.GoBackAsync();
        await Assertions.Expect(Page.Locator("#confirmButton")).ToHaveCountAsync(0);
        await Page.GoForwardAsync();
        await WaitForUrlAsync($"shared-folders/{folder.ManifestId}", "in-folder@example.tld");

        await Page.GetByRole(AriaRole.Button, new() { Name = "Delete folder" }).ClickAsync();
        await Page.Locator("#confirmButton").ClickAsync();
        await Assertions.Expect(Page.GetByText("Shared folder deleted.").First).ToBeVisibleAsync();

        await Assertions.Expect(Page.GetByText("This folder does not exist (anymore).")).ToBeVisibleAsync();

        var stored = await DbContext.EmailClaims.AsNoTracking().SingleAsync(c => c.Id == claim.Id);
        var folderLeft = await DbContext.Groups.AnyAsync(g => g.Id == folder.OwnerGroupId) || await DbContext.VaultManifests.AnyAsync(m => m.ManifestId == folder.ManifestId);
        Assert.Multiple(() =>
        {
            Assert.That(stored.VaultManifestId, Is.EqualTo(ownerManifest.ManifestId), "The alias should belong to the owner's personal vault");
            Assert.That(stored.State, Is.EqualTo(EmailClaimState.Active), "The alias should keep working until the owner's next vault write");
            Assert.That(folderLeft, Is.False, "Nothing of the folder should be left");
        });
    }

    /// <summary>
    /// An earlier revision can be restored for a shared folder and for a personal vault; only the latter logs its user out.
    /// </summary>
    /// <returns>Async task.</returns>
    [Test]
    public async Task RestoreManifestRevisionTest()
    {
        var (owner, _, personal, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "restore-owner@example.tld", "restore-owner@example.tld");
        var (folder, _) = await TestUserSeeder.CreateSharedFolderAsync(DbContext, owner);
        foreach (var manifest in new[] { personal, folder })
        {
            manifest.StorageFormat = VaultManifestBase.ManifestStorageFormat;
            manifest.ManifestBlob = [1];
            manifest.CredentialsCount = 11;
            var earlier = VaultManifestsHistory.CreateFrom(manifest);
            manifest.ManifestBlob = [2];
            manifest.CredentialsCount = 22;
            manifest.RevisionNumber = 2;
            DbContext.VaultManifestsHistory.Add(earlier);
            DbContext.VaultBlobReferences.AddRange(
                new VaultBlobReference { ManifestId = manifest.ManifestId, RevisionNumber = 1, BlobHash = "earlier" },
                new VaultBlobReference { ManifestId = manifest.ManifestId, RevisionNumber = 2, BlobHash = "latest" });
        }

        DbContext.AliasVaultUserRefreshTokens.Add(new AliasVaultUserRefreshToken { Id = Guid.NewGuid(), UserId = owner.Id, DeviceIdentifier = "test", IpAddress = "127.0.0.1", TokenHash = "restore-token", CreatedAt = DateTime.UtcNow, ExpireDate = DateTime.UtcNow.AddDays(1) });
        await DbContext.SaveChangesAsync();

        await NavigateUsingBlazorRouter($"shared-folders/{folder.ManifestId}");
        await WaitForUrlAsync($"shared-folders/{folder.ManifestId}", "Manifest revisions (2)");
        await Page.GetByRole(AriaRole.Button, new() { Name = "Restore" }).ClickAsync();
        await Page.Locator("#confirmButton").ClickAsync();
        await Assertions.Expect(Page.GetByText("Revision 1 restored.").First).ToBeVisibleAsync();
        await AssertRestoredAsync(folder.ManifestId);
        Assert.That(await DbContext.AliasVaultUserRefreshTokens.AnyAsync(t => t.UserId == owner.Id), Is.True, "Restoring a folder should not log anybody out");

        await NavigateUsingBlazorRouter($"users/{owner.Id}");
        await WaitForUrlAsync($"users/{owner.Id}", "Logged in devices (1)");
        await Page.Locator("#personal-vault summary").ClickAsync();
        await Page.Locator("#personal-vault").GetByRole(AriaRole.Button, new() { Name = "Restore" }).ClickAsync();
        await Page.Locator("#confirmButton").ClickAsync();
        await Assertions.Expect(Page.GetByText("Logged in devices (0)")).ToBeVisibleAsync();
        await AssertRestoredAsync(personal.ManifestId);
    }

    private async Task AssertRestoredAsync(Guid manifestId)
    {
        var current = await DbContext.VaultManifests.AsNoTracking().SingleAsync(m => m.ManifestId == manifestId);
        var history = await DbContext.VaultManifestsHistory.AsNoTracking().SingleAsync(m => m.ManifestId == manifestId);
        var blobs = await DbContext.VaultBlobReferences.AsNoTracking().Where(r => r.ManifestId == manifestId).ToDictionaryAsync(r => r.BlobHash, r => r.RevisionNumber);
        Assert.Multiple(() =>
        {
            Assert.That((current.RevisionNumber, current.CredentialsCount), Is.EqualTo((3L, 11)), "The earlier revision should be current under a new number");
            Assert.That(current.ManifestBlob, Is.EqualTo(new byte[] { 1 }));
            Assert.That((history.RevisionNumber, history.CredentialsCount), Is.EqualTo((2L, 22)), "The replaced revision should be kept");
            Assert.That(blobs, Is.EquivalentTo(new Dictionary<string, long> { ["earlier"] = 3, ["latest"] = 2 }), "Each revision should keep its attachments");
        });
    }
}
