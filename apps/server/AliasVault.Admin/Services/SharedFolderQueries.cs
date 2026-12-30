//-----------------------------------------------------------------------
// <copyright file="SharedFolderQueries.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Services;

using AliasServerDb;
using AliasServerDb.Models;
using AliasVault.Admin.Main.Models;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Queries about shared folders: who is in them and what they hold.
/// </summary>
public static class SharedFolderQueries
{
    /// <summary>
    /// Projects every shared folder with its owner and usage.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <returns>The query.</returns>
    public static IQueryable<SharedFolderRow> SharedFolders(this AliasServerDbContext context)
    {
        var storage = context.ManifestStorage();
        var cutoff = DateTime.UtcNow - VaultManifestInvitation.Lifetime;
        return context.VaultManifests.Where(m => m.OwnerGroup.Type == GroupType.Shared).Select(m => new SharedFolderRow
        {
            ManifestId = m.ManifestId,
            GroupId = m.OwnerGroupId,
            Owner = context.GroupMembers.Where(g => g.GroupId == m.OwnerGroupId && g.Role == GroupRole.Owner).Select(g => new UserDisplay { UserId = g.UserId, UserName = g.User.UserName, Blocked = g.User.Blocked }).FirstOrDefault(),
            MemberCount = context.GroupMembers.Count(g => g.GroupId == m.OwnerGroupId && g.Role != GroupRole.Owner),
            OpenInvitationCount = context.VaultManifestInvitations.Count(i => i.VaultManifestId == m.ManifestId && i.State == VaultManifestInvitationState.Pending && i.CreatedAt >= cutoff),
            CredentialCount = m.CredentialsCount,
            AliasCount = context.EmailClaims.Count(c => c.VaultManifestId == m.ManifestId && c.State != EmailClaimState.Removed),
            StorageKb = storage.Where(s => s.ManifestId == m.ManifestId).Select(s => s.StorageKb).FirstOrDefault(),
            CreatedAt = m.OwnerGroup.CreatedAt,
            UpdatedAt = m.UpdatedAt,
            UpdatedBy = m.UpdatedByUser!.UserName,
        });
    }

    /// <summary>
    /// Loads shared folders together with their names.
    /// </summary>
    /// <param name="folders">The query on <see cref="SharedFolders"/>.</param>
    /// <param name="context">The database context.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>The folders.</returns>
    public static async Task<List<SharedFolderRow>> ToNamedListAsync(this IQueryable<SharedFolderRow> folders, AliasServerDbContext context, CancellationToken cancellationToken = default)
    {
        var rows = await folders.ToListAsync(cancellationToken);
        var names = await GetNamesAsync(context, rows.Select(f => (Guid?)f.ManifestId), cancellationToken);
        rows.ForEach(f => f.Name = names.GetValueOrDefault(f.ManifestId));
        return rows;
    }

    /// <summary>
    /// Names shared folders by their number among the ones their owner still has, the oldest first.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="manifestIds">The shared manifests, where null and personal ones are skipped.</param>
    /// <param name="cancellationToken">The cancellation token.</param>
    /// <returns>The names by manifest id, without the folders that do not exist anymore.</returns>
    public static async Task<Dictionary<Guid, string>> GetNamesAsync(AliasServerDbContext context, IEnumerable<Guid?> manifestIds, CancellationToken cancellationToken = default)
    {
        var ids = manifestIds.OfType<Guid>().Distinct().ToList();
        if (ids.Count == 0)
        {
            return [];
        }

        var owned = from member in context.GroupMembers
                    join manifest in context.VaultManifests on member.GroupId equals manifest.OwnerGroupId
                    where member.Role == GroupRole.Owner && member.Group.Type == GroupType.Shared
                    select new { member.UserId, member.Group.CreatedAt, manifest.ManifestId };
        var ownerIds = owned.Where(f => ids.Contains(f.ManifestId)).Select(f => f.UserId);
        var folders = await owned.Where(f => ownerIds.Contains(f.UserId)).OrderBy(f => f.CreatedAt).ThenBy(f => f.ManifestId).ToListAsync(cancellationToken);
        return folders.GroupBy(f => f.UserId)
            .SelectMany(g => g.Select((f, index) => (f.ManifestId, Name: $"Shared folder {index + 1}")))
            .ToDictionary(f => f.ManifestId, f => f.Name);
    }

    /// <summary>
    /// Gets the people in a shared folder, the owner first, followed by those with an open invitation.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="folder">The shared folder.</param>
    /// <returns>The people.</returns>
    public static async Task<List<SharedFolderMemberRow>> GetPeopleAsync(AliasServerDbContext context, SharedFolderRow folder)
    {
        var members = await context.GroupMembers.Where(m => m.GroupId == folder.GroupId)
            .OrderBy(m => m.Role == GroupRole.Owner ? 0 : 1).ThenBy(m => m.CreatedAt)
            .Select(m => new SharedFolderMemberRow
            {
                User = new UserDisplay { UserId = m.UserId, UserName = m.User.UserName, Blocked = m.User.Blocked },
                Role = m.Role == GroupRole.Owner ? "Owner" : "Member",
                CanBeRemoved = m.Role != GroupRole.Owner,
                Since = m.CreatedAt,
            })
            .ToListAsync();

        var cutoff = DateTime.UtcNow - VaultManifestInvitation.Lifetime;
        var invited = await context.VaultManifestInvitations.Where(i => i.VaultManifestId == folder.ManifestId && i.State == VaultManifestInvitationState.Pending && i.CreatedAt >= cutoff)
            .OrderBy(i => i.CreatedAt)
            .Select(i => new SharedFolderMemberRow
            {
                User = new UserDisplay { UserId = i.InviteeUserId, UserName = i.Invitee.UserName, Blocked = i.Invitee.Blocked },
                Role = "Invited",
                CanBeRemoved = true,
                Since = i.CreatedAt,
            })
            .ToListAsync();

        return [.. members, .. invited];
    }
}
