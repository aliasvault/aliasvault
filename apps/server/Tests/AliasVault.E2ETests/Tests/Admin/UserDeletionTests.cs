//-----------------------------------------------------------------------
// <copyright file="UserDeletionTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.E2ETests.Tests.Admin;

using AliasServerDb;
using AliasServerDb.Abstracts;
using AliasServerDb.Models;
using AliasVault.IntegrationTests;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// End-to-end tests for deleting a user in the admin.
/// </summary>
[Parallelizable(ParallelScope.Self)]
[Category("AdminTests")]
[TestFixture]
public class UserDeletionTests : AdminPlaywrightTest
{
    /// <summary>
    /// A user who owns a shared folder somebody else is in cannot be deleted; once nobody else is in it, the folder is deleted along with the user.
    /// </summary>
    /// <returns>Async task.</returns>
    [Test]
    public async Task DeleteUserWhoSharesFolderTest()
    {
        var (owner, _, _, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "deletion-owner@example.tld", "deletion-owner@example.tld");
        var (member, _, _, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "deletion-member@example.tld", "deletion-member@example.tld");

        var now = DateTime.UtcNow;
        var sharedGroup = new Group { Id = Guid.NewGuid(), Name = "Shared", Type = GroupType.Shared, CreatedAt = now, UpdatedAt = now };
        var memberMembership = new GroupMember { Id = Guid.NewGuid(), GroupId = sharedGroup.Id, UserId = member.Id, Role = GroupRole.Member, CreatedAt = now, UpdatedAt = now };
        DbContext.Groups.Add(sharedGroup);
        DbContext.GroupMembers.Add(new GroupMember { Id = Guid.NewGuid(), GroupId = sharedGroup.Id, UserId = owner.Id, Role = GroupRole.Owner, CreatedAt = now, UpdatedAt = now });
        DbContext.GroupMembers.Add(memberMembership);
        DbContext.VaultManifests.Add(new VaultManifest { ManifestId = Guid.NewGuid(), OwnerGroupId = sharedGroup.Id, StorageFormat = VaultManifestBase.LegacyStorageFormat, RevisionNumber = 1, CreatedAt = now, UpdatedAt = now });
        await DbContext.SaveChangesAsync();

        var deleteButton = Page.GetByRole(AriaRole.Button, new() { Name = "Yes, I'm sure" });
        var refusal = Page.GetByText("cannot be deleted because it owns shared folders");

        // While the member is in the folder, the page explains why and offers no deletion.
        await NavigateUsingBlazorRouter($"users/{owner.Id}/delete");
        await WaitForUrlAsync($"users/{owner.Id}/delete", "deletion-owner@example.tld");
        await Assertions.Expect(refusal).ToBeVisibleAsync();
        await Assertions.Expect(deleteButton).ToBeDisabledAsync();

        // The member leaves the folder.
        DbContext.GroupMembers.Remove(memberMembership);
        await DbContext.SaveChangesAsync();

        await NavigateBrowser($"users/{owner.Id}/delete");
        await WaitForUrlAsync($"users/{owner.Id}/delete", "deletion-owner@example.tld");
        await Assertions.Expect(deleteButton).ToBeEnabledAsync();
        await Assertions.Expect(refusal).ToHaveCountAsync(0);

        await deleteButton.ClickAsync();
        await WaitForUrlAsync("users", "User successfully deleted");

        var ownerExists = await DbContext.AliasVaultUsers.AnyAsync(u => u.Id == owner.Id);
        var sharedGroupExists = await DbContext.Groups.AnyAsync(g => g.Id == sharedGroup.Id);
        var memberExists = await DbContext.AliasVaultUsers.AnyAsync(u => u.Id == member.Id);
        Assert.Multiple(() =>
        {
            Assert.That(ownerExists, Is.False, "The owner should be deleted");
            Assert.That(sharedGroupExists, Is.False, "The shared folder the owner had alone should be deleted along with them");
            Assert.That(memberExists, Is.True, "The member should be left alone");
        });
    }
}
