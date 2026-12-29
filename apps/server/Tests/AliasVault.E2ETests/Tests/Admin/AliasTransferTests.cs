//-----------------------------------------------------------------------
// <copyright file="AliasTransferTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.E2ETests.Tests.Admin;

using AliasServerDb;
using AliasServerDb.Models;
using AliasVault.IntegrationTests;
using AliasVault.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// End-to-end tests for transferring email aliases to another account in the admin.
/// </summary>
[Parallelizable(ParallelScope.Self)]
[Category("AdminTests")]
[TestFixture]
public class AliasTransferTests : AdminPlaywrightTest
{
    /// <summary>
    /// An alias goes to any account after a confirmation, also one without an owner.
    /// </summary>
    /// <returns>Async task.</returns>
    [Test]
    public async Task TransferAliasTest()
    {
        var (userA, _, manifestA, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "alias-user-a", "alias-user-a@example.tld", configureUser: u => u.NormalizedUserName = "ALIAS-USER-A");
        var (userB, _, manifestB, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "alias-user-b", "alias-user-b@example.tld", configureUser: u => u.NormalizedUserName = "ALIAS-USER-B");
        var owned = TestUserSeeder.CreateEmailClaim(manifestA.ManifestId, "transfer-owned@example.tld");
        var ownerless = TestUserSeeder.CreateEmailClaim(manifestA.ManifestId, "transfer-ownerless@example.tld", disabled: true);
        ownerless.VaultManifestId = null;
        DbContext.EmailClaims.AddRange(owned, ownerless);
        await DbContext.SaveChangesAsync();

        await NavigateUsingBlazorRouter("aliases");
        await WaitForUrlAsync("aliases", "transfer-owned@example.tld");

        // Transferring warns that the previous owner loses the alias.
        await SelectAndTransferAsync("transfer-owned@example.tld", "alias-user-b");
        await Assertions.Expect(Page.GetByText("Transfer 1 email alias to alias-user-b? The previous owner will no longer receive emails on it.")).ToBeVisibleAsync();
        await ConfirmAsync("Transferred 1 email alias to alias-user-b.");
        Assert.That(await GetOwnerAsync(owned.Id), Is.EqualTo((manifestB.ManifestId, EmailClaimState.Active)));

        // Searching for a username finds what that account owns.
        await Page.Locator("#search").FillAsync("alias-user-b");
        await Assertions.Expect(Page.GetByText("transfer-ownerless@example.tld")).ToHaveCountAsync(0);
        await Assertions.Expect(Page.GetByLabel("Select transfer-owned@example.tld")).ToBeVisibleAsync();
        await Page.Locator("#search").FillAsync("transfer-ownerless");

        // One without an owner can go to anybody.
        await SelectAndTransferAsync("transfer-ownerless@example.tld", "alias-user-a");
        await Assertions.Expect(Page.GetByText("Transfer 1 email alias to alias-user-a?", new() { Exact = true })).ToBeVisibleAsync();
        await ConfirmAsync("Transferred 1 email alias to alias-user-a.");
        Assert.That(await GetOwnerAsync(ownerless.Id), Is.EqualTo((manifestA.ManifestId, EmailClaimState.Active)));

        var logged = await DbContext.AuthLogs.CountAsync(l => l.EventType == AuthEventType.EmailAliasAdminTransfer && l.UserId == null);
        Assert.That(logged, Is.EqualTo(2), "Both transfers should be in the auth log");
    }

    /// <summary>
    /// Selects an alias, picks the username from the suggestions for a part of it and presses Transfer.
    /// </summary>
    /// <param name="address">The alias.</param>
    /// <param name="username">The new owner.</param>
    /// <returns>Async task.</returns>
    private async Task SelectAndTransferAsync(string address, string username)
    {
        await Page.GetByLabel($"Select {address}").CheckAsync();
        await Page.Locator("#transfer-username").FillAsync(username[^6..].ToUpperInvariant());
        await Page.Locator("#transfer-panel").GetByRole(AriaRole.Listitem).Filter(new() { HasText = username }).ClickAsync();
        await Assertions.Expect(Page.Locator("#transfer-username")).ToHaveValueAsync(username);
        await Page.Locator("#transfer-panel").GetByRole(AriaRole.Button, new() { Name = "Transfer" }).ClickAsync();
    }

    /// <summary>
    /// Confirms the open dialog and waits for the notification.
    /// </summary>
    /// <param name="message">The notification to wait for.</param>
    /// <returns>Async task.</returns>
    private async Task ConfirmAsync(string message)
    {
        await Page.Locator("#confirmButton").ClickAsync();
        await Assertions.Expect(Page.GetByText(message).First).ToBeVisibleAsync();
    }

    /// <summary>
    /// Gets the current owner and state of an alias.
    /// </summary>
    /// <param name="claimId">The email claim.</param>
    /// <returns>The owning manifest and the state.</returns>
    private async Task<(Guid? ManifestId, EmailClaimState State)> GetOwnerAsync(Guid claimId)
    {
        var claim = await DbContext.EmailClaims.AsNoTracking().SingleAsync(c => c.Id == claimId);
        return (claim.VaultManifestId, claim.State);
    }
}
