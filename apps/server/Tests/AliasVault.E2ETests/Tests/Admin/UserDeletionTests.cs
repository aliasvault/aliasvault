//-----------------------------------------------------------------------
// <copyright file="UserDeletionTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.E2ETests.Tests.Admin;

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

        var (folder, _) = await TestUserSeeder.CreateSharedFolderAsync(DbContext, owner, member);

        var deleteButton = Page.GetByRole(AriaRole.Button, new() { Name = "Yes, I'm sure" });
        var refusal = Page.GetByText("cannot be deleted because it owns shared folders");

        // While the member is in the folder, the page explains why and offers no deletion.
        await NavigateUsingBlazorRouter($"users/{owner.Id}/delete");
        await WaitForUrlAsync($"users/{owner.Id}/delete", "deletion-owner@example.tld");
        await Assertions.Expect(refusal).ToBeVisibleAsync();
        await Assertions.Expect(deleteButton).ToBeDisabledAsync();

        // The page links to the folder in use, where the admin takes the member out.
        await Page.GetByRole(AriaRole.Link, new() { Name = "Shared folder 1" }).ClickAsync();
        await WaitForUrlAsync($"shared-folders/{folder.ManifestId}", "deletion-member@example.tld");
        await Page.GetByRole(AriaRole.Row, new() { Name = "deletion-member@example.tld Member" }).GetByRole(AriaRole.Button, new() { Name = "Remove" }).ClickAsync();
        await Page.Locator("#confirmButton").ClickAsync();
        await Assertions.Expect(Page.GetByText("Removed deletion-member@example.tld from the shared folder.").First).ToBeVisibleAsync();

        await NavigateBrowser($"users/{owner.Id}/delete");
        await WaitForUrlAsync($"users/{owner.Id}/delete", "deletion-owner@example.tld");
        await Assertions.Expect(deleteButton).ToBeEnabledAsync();
        await Assertions.Expect(refusal).ToHaveCountAsync(0);

        await deleteButton.ClickAsync();
        await WaitForUrlAsync("users", "User successfully deleted");

        var ownerExists = await DbContext.AliasVaultUsers.AnyAsync(u => u.Id == owner.Id);
        var sharedGroupExists = await DbContext.Groups.AnyAsync(g => g.Id == folder.OwnerGroupId);
        var memberExists = await DbContext.AliasVaultUsers.AnyAsync(u => u.Id == member.Id);
        Assert.Multiple(() =>
        {
            Assert.That(ownerExists, Is.False, "The owner should be deleted");
            Assert.That(sharedGroupExists, Is.False, "The shared folder the owner had alone should be deleted along with them");
            Assert.That(memberExists, Is.True, "The member should be left alone");
        });
    }
}
