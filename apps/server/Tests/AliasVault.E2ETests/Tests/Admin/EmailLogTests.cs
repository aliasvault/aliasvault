//-----------------------------------------------------------------------
// <copyright file="EmailLogTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.E2ETests.Tests.Admin;

using AliasServerDb;
using AliasVault.IntegrationTests;

/// <summary>
/// End-to-end tests for email log feature.
/// </summary>
[Parallelizable(ParallelScope.Self)]
[Category("AdminTests")]
[TestFixture]
public class EmailLogTests : AdminPlaywrightTest
{
    /// <summary>
    /// The emails page leads to the aliases page, which shows the stored emails per alias, last received first.
    /// </summary>
    /// <returns>Async task.</returns>
    [Test]
    public async Task EmailLogIndexTest()
    {
        var (_, _, manifest, _) = await TestUserSeeder.CreateTestUserAsync(DbContext, "email-log@example.tld", "email-log@example.tld");
        var now = DateTime.UtcNow;
        DbContext.EmailClaims.AddRange(
            TestUserSeeder.CreateEmailClaim(manifest.ManifestId, "older-mail@example.tld", createdAt: now.AddDays(-3)),
            TestUserSeeder.CreateEmailClaim(manifest.ManifestId, "recent-mail@example.tld", createdAt: now.AddDays(-9)),
            TestUserSeeder.CreateEmailClaim(manifest.ManifestId, "without-mail@example.tld"));
        DbContext.Emails.AddRange(CreateEmail("older-mail", now.AddDays(-2)), CreateEmail("older-mail", now.AddDays(-1)), CreateEmail("recent-mail", now));
        await DbContext.SaveChangesAsync();

        await NavigateUsingBlazorRouter("emails");
        await WaitForUrlAsync("emails", "received mails");
        await Page.GetByRole(AriaRole.Link, new() { Name = "Email aliases" }).ClickAsync();
        await WaitForUrlAsync("aliases", "older-mail@example.tld");
        var addresses = Page.GetByRole(AriaRole.Link, new() { NameRegex = new("-mail@example.tld") });
        await Assertions.Expect(addresses).ToHaveTextAsync(["recent-mail@example.tld", "older-mail@example.tld", "without-mail@example.tld"]);
        await Page.GetByRole(AriaRole.Table).GetByText("Emails", new() { Exact = true }).ClickAsync();
        await Assertions.Expect(addresses).ToHaveTextAsync(["without-mail@example.tld", "recent-mail@example.tld", "older-mail@example.tld"]);
    }

    private static Email CreateEmail(string localPart, DateTime receivedAt) => new()
    {
        Subject = "Subject",
        From = "sender@example.com",
        FromLocal = "sender",
        FromDomain = "example.com",
        To = $"{localPart}@example.tld",
        ToLocal = localPart,
        ToDomain = "example.tld",
        Date = receivedAt,
        DateSystem = receivedAt,
        MessageSourceBytes = [],
    };
}
