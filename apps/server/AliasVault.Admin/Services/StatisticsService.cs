//-----------------------------------------------------------------------
// <copyright file="StatisticsService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Services;

using AliasServerDb;
using AliasServerDb.Extensions;
using AliasServerDb.Factories;
using AliasServerDb.Models;
using AliasVault.Admin.Main.Models;
using AliasVault.Auth.IpAddress;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Server-wide and per-user usage statistics. A shared folder counts towards its owner.
/// </summary>
/// <param name="contextFactory">Database context factory.</param>
public class StatisticsService(IAliasServerDbContextFactory contextFactory)
{
    private const string UnknownUsername = "Unknown";

    /// <summary>
    /// Formats kilobytes into a human-readable size (e.g. "1.5 MB").
    /// </summary>
    /// <param name="kilobytes">Number of kilobytes.</param>
    /// <returns>Formatted size.</returns>
    public static string FormatKilobytes(long kilobytes)
    {
        string[] suffixes = ["KB", "MB", "GB", "TB"];
        var counter = 0;
        decimal number = kilobytes;
        while (Math.Round(number / 1024) >= 1 && counter < suffixes.Length - 1)
        {
            number /= 1024;
            counter++;
        }

        return $"{number:n1} {suffixes[counter]}";
    }

    /// <summary>
    /// Formats bytes into a human-readable size (e.g. "412 B", "1.5 MB").
    /// </summary>
    /// <param name="bytes">Number of bytes.</param>
    /// <returns>Formatted size.</returns>
    public static string FormatBytes(long bytes)
    {
        if (bytes < 1024)
        {
            return $"{bytes} B";
        }

        string[] suffixes = ["KB", "MB", "GB", "TB"];
        var counter = 0;
        decimal number = bytes / 1024m;
        while (Math.Round(number / 1024) >= 1 && counter < suffixes.Length - 1)
        {
            number /= 1024;
            counter++;
        }

        return $"{number:n1} {suffixes[counter]}";
    }

    /// <summary>
    /// Gets the all-time totals of this server.
    /// </summary>
    /// <returns>Server totals.</returns>
    public async Task<ServerStatistics> GetServerStatisticsAsync()
    {
        await using var context = await contextFactory.CreateDbContextAsync();

        return new ServerStatistics
        {
            TotalUsers = await context.AliasVaultUsers.CountAsync(),
            TotalAliases = await context.EmailClaims.CountAsync(c => c.State != EmailClaimState.Removed && c.VaultManifestId != null),
            TotalEmails = await context.Emails.CountAsync(),
            TotalVaultStorageKb = await context.ManifestStorage().SumAsync(x => x.StorageKb),
        };
    }

    /// <summary>
    /// Gets paginated top users by vault storage.
    /// </summary>
    /// <param name="page">Page number (1-based).</param>
    /// <param name="pageSize">Number of items per page.</param>
    /// <returns>Paginated list of top users by storage with total count.</returns>
    public async Task<(List<TopUserByStorage> Users, int TotalCount)> GetTopUsersByStoragePaginatedAsync(int page, int pageSize)
    {
        await using var context = await contextFactory.CreateDbContextAsync();

        var totalCount = await context.AliasVaultUsers.CountAsync();
        var topUsers = await context.AliasVaultUsers
            .WithVaultStorage(context)
            .OrderByDescending(x => x.VaultStorageKb)
            .ThenBy(x => x.User.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(x => new { x.User.Id, x.User.UserName, x.User.Blocked, x.VaultStorageKb })
            .ToListAsync();

        var users = topUsers.Select(u => new TopUserByStorage
        {
            User = new UserDisplay { UserId = u.Id, UserName = u.UserName ?? UnknownUsername, Blocked = u.Blocked },
            StorageBytes = u.VaultStorageKb,
            StorageDisplaySize = FormatKilobytes(u.VaultStorageKb),
        }).ToList();

        return (users, totalCount);
    }

    /// <summary>
    /// Gets paginated top users by number of live email aliases in their personal vault and the shared folders they own.
    /// </summary>
    /// <param name="page">Page number (1-based).</param>
    /// <param name="pageSize">Number of items per page.</param>
    /// <returns>Paginated list of top users by aliases with total count.</returns>
    public async Task<(List<TopUserByAliases> Users, int TotalCount)> GetTopUsersByAliasesPaginatedAsync(int page, int pageSize)
    {
        await using var context = await contextFactory.CreateDbContextAsync();

        // Only claims that are not Removed are still carried by their owning manifest.
        var liveLinksPerUser = context.EmailClaims
            .Where(c => c.State != EmailClaimState.Removed)
            .Join(context.GroupMembers.Where(g => g.Role == GroupRole.Owner), c => c.VaultManifest!.OwnerGroupId, g => g.GroupId, (c, g) => new { g.User.Id, g.User.UserName, g.User.Blocked })
            .GroupBy(x => new { x.Id, x.UserName, x.Blocked })
            .Select(g => new { UserId = g.Key.Id, Username = g.Key.UserName, g.Key.Blocked, AliasCount = g.Count() });

        var totalCount = await liveLinksPerUser.CountAsync();
        var topUsers = await liveLinksPerUser
            .OrderByDescending(u => u.AliasCount)
            .ThenBy(u => u.UserId)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var users = topUsers.Select(u => new TopUserByAliases
        {
            User = new UserDisplay { UserId = u.UserId, UserName = u.Username ?? UnknownUsername, Blocked = u.Blocked },
            AliasCount = u.AliasCount,
        }).ToList();

        return (users, totalCount);
    }

    /// <summary>
    /// Gets paginated top users by number of stored emails their personal vault and the shared folders they own can decrypt.
    /// </summary>
    /// <param name="page">Page number (1-based).</param>
    /// <param name="pageSize">Number of items per page.</param>
    /// <returns>Paginated list of top users by emails with total count.</returns>
    public async Task<(List<TopUserByEmails> Users, int TotalCount)> GetTopUsersByEmailsPaginatedAsync(int page, int pageSize)
    {
        await using var context = await contextFactory.CreateDbContextAsync();

        // An email belongs to a user when its symmetric key was wrapped for a delivery key of a manifest they own. Emails are counted once per user even if several of their delivery keys wrapped it.
        var emailsPerUser = context.EmailDecryptionKeys
            .Join(context.GroupMembers.Where(g => g.Role == GroupRole.Owner), d => d.VaultManifestDeliveryKey.VaultManifest.OwnerGroupId, g => g.GroupId, (d, g) => new { d.EmailId, g.User.Id, g.User.UserName, g.User.Blocked })
            .GroupBy(x => new { x.Id, x.UserName, x.Blocked })
            .Select(g => new { UserId = g.Key.Id, Username = g.Key.UserName, g.Key.Blocked, EmailCount = g.Select(x => x.EmailId).Distinct().Count() });

        var totalCount = await emailsPerUser.CountAsync();
        var topUsers = await emailsPerUser
            .OrderByDescending(u => u.EmailCount)
            .ThenBy(u => u.UserId)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var users = topUsers.Select(u => new TopUserByEmails
        {
            User = new UserDisplay { UserId = u.UserId, UserName = u.Username ?? UnknownUsername, Blocked = u.Blocked },
            EmailCount = u.EmailCount,
        }).ToList();

        return (users, totalCount);
    }

    /// <summary>
    /// Gets paginated top users by number of credentials in their personal vault and the shared folders they own.
    /// </summary>
    /// <param name="page">Page number (1-based).</param>
    /// <param name="pageSize">Number of items per page.</param>
    /// <returns>Paginated list of top users by credentials with total count.</returns>
    public async Task<(List<TopUserByCredentials> Users, int TotalCount)> GetTopUsersByCredentialsPaginatedAsync(int page, int pageSize)
    {
        await using var context = await contextFactory.CreateDbContextAsync();

        var credentialsPerUser = context.VaultManifests
            .Join(context.GroupMembers.Where(g => g.Role == GroupRole.Owner), m => m.OwnerGroupId, g => g.GroupId, (m, g) => new { g.User.Id, g.User.UserName, g.User.Blocked, m.CredentialsCount })
            .GroupBy(x => new { x.Id, x.UserName, x.Blocked })
            .Select(g => new { UserId = g.Key.Id, Username = g.Key.UserName, g.Key.Blocked, CredentialCount = g.Sum(x => x.CredentialsCount) });

        var totalCount = await credentialsPerUser.CountAsync();
        var topUsers = await credentialsPerUser
            .OrderByDescending(u => u.CredentialCount)
            .ThenBy(u => u.UserId)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var users = topUsers.Select(u => new TopUserByCredentials
        {
            User = new UserDisplay { UserId = u.UserId, UserName = u.Username ?? UnknownUsername, Blocked = u.Blocked },
            CredentialCount = u.CredentialCount,
        }).ToList();

        return (users, totalCount);
    }

    /// <summary>
    /// Gets what counts towards a single user.
    /// </summary>
    /// <param name="userId">The user ID to get statistics for.</param>
    /// <returns>User usage statistics.</returns>
    public async Task<UserUsageStatistics> GetUserUsageStatisticsAsync(string userId)
    {
        await using var context = await contextFactory.CreateDbContextAsync();

        return new UserUsageStatistics
        {
            Personal = await GetVaultUsageAsync(context, context.OwnedGroupIds(userId, GroupType.Personal)),
            SharedFolders = await GetVaultUsageAsync(context, context.OwnedGroupIds(userId, GroupType.Shared)),
        };
    }

    /// <summary>
    /// Gets the top 10 IP address ranges by number of user accounts that logged in from them (last octet anonymized).
    /// </summary>
    /// <returns>List of top IP addresses.</returns>
    public async Task<List<TopIpAddress>> GetTopIpAddressesAsync()
    {
        await using var context = await contextFactory.CreateDbContextAsync();

        var ipStats = await context.AuthLogs
            .Where(al => al.IpAddress != null && al.IpAddress != IpAddressUtility.AnonymizedIp && al.IsSuccess)
            .GroupBy(al => al.IpAddress)
            .Select(g => new { IpAddress = g.Key, UniqueUsernames = g.Select(al => al.UserId ?? al.Username).Distinct().Count(), LastActivity = g.Max(al => al.Timestamp) })
            .OrderByDescending(ip => ip.UniqueUsernames)
            .Take(10)
            .ToListAsync();

        return ipStats.Select(ip => new TopIpAddress
        {
            OriginalIpAddress = ip.IpAddress!,
            IpAddress = AnonymizeIpAddress(ip.IpAddress!),
            UniqueUserCount = ip.UniqueUsernames,
            LastActivity = ip.LastActivity,
        }).ToList();
    }

    /// <summary>
    /// Gets the usage of every vault owned by the given groups.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="groupIds">The owning groups.</param>
    /// <returns>The usage.</returns>
    private static async Task<VaultUsage> GetVaultUsageAsync(AliasServerDbContext context, IQueryable<Guid> groupIds)
    {
        return new VaultUsage
        {
            Credentials = await context.VaultManifests.Where(m => groupIds.Contains(m.OwnerGroupId)).SumAsync(m => m.CredentialsCount),
            Aliases = await context.EmailClaims.CountAsync(c => c.State != EmailClaimState.Removed && groupIds.Contains(c.VaultManifest!.OwnerGroupId)),
            Emails = await context.Emails.CountAsync(e => e.DecryptionKeys.Any(d => groupIds.Contains(d.VaultManifestDeliveryKey.VaultManifest.OwnerGroupId))),
        };
    }

    /// <summary>
    /// Anonymizes the last segment of an IP address for display.
    /// </summary>
    /// <param name="ipAddress">The IP address to anonymize.</param>
    /// <returns>Anonymized IP address.</returns>
    private static string AnonymizeIpAddress(string ipAddress)
    {
        var parts = ipAddress.Split('.');
        if (parts.Length == 4)
        {
            return $"{parts[0]}.{parts[1]}.{parts[2]}.xxx";
        }

        var lastColonIndex = ipAddress.LastIndexOf(':');
        if (lastColonIndex > 0)
        {
            return ipAddress[..lastColonIndex] + ":xxx";
        }

        return IpAddressUtility.AnonymizedIp;
    }
}
