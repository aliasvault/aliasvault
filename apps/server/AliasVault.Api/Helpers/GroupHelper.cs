//-----------------------------------------------------------------------
// <copyright file="GroupHelper.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Helpers;

using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text.Json;
using AliasServerDb;
using AliasServerDb.Models;
using AliasVault.Shared.Models.Enums;
using AliasVault.Shared.Models.WebApi.V2.Vault;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Helper for group operations.
/// </summary>
public static class GroupHelper
{
    /// <summary>
    /// Get the ids of the open offers of access to a shared manifest addressed to a user that they can still accept
    /// (not expired, and made by somebody who still owns the group and holds the manifest's key).
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="userId">The invitee.</param>
    /// <param name="createdAfter">Offers created before this have expired.</param>
    /// <returns>The ids of the open offers, in ascending order.</returns>
    public static async Task<List<Guid>> GetOpenInvitationIdsAsync(AliasServerDbContext context, string userId, DateTime createdAfter)
    {
        return await context.VaultManifestInvitations
            .Where(i => i.InviteeUserId == userId && i.State == VaultManifestInvitationState.Pending && i.Group.Type == GroupType.Shared && i.CreatedAt >= createdAfter)
            .Where(i => context.GroupMembers.Any(m => m.GroupId == i.GroupId && m.UserId == i.InviterUserId && m.Role == GroupRole.Owner))
            .Where(i => context.VaultManifestAccessKeys.Any(k => k.UserId == i.InviterUserId && k.Type == ManifestKeyType.GrantKey && k.VaultManifestId == i.VaultManifestId))
            .OrderBy(i => i.Id)
            .Select(i => i.Id)
            .ToListAsync();
    }

    /// <summary>
    /// Get the revision of a user's open invitations: a hash of their ids, so it changes whenever the set does.
    /// </summary>
    /// <param name="invitationIds">The ids from <see cref="GetOpenInvitationIdsAsync"/>.</param>
    /// <returns>The revision (base64url).</returns>
    public static string ComputeInvitationsRevision(List<Guid> invitationIds) => Base64Url.EncodeToString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(invitationIds)));

    /// <summary>
    /// Get the user's role in every <see cref="GroupType.Shared"/> group they are in.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="userId">The user.</param>
    /// <returns>The roles by group id.</returns>
    public static async Task<Dictionary<Guid, GroupRole>> GetSharedGroupRolesAsync(AliasServerDbContext context, string userId)
    {
        return await context.GroupMembers.Where(m => m.UserId == userId && m.Group.Type == GroupType.Shared).ToDictionaryAsync(m => m.GroupId, m => m.Role);
    }

    /// <summary>
    /// Get what a role allows on the shared manifests of its group.
    /// </summary>
    /// <param name="role">The role.</param>
    /// <returns>The permissions.</returns>
    public static IReadOnlyList<ManifestPermission> GetManifestPermissions(GroupRole role) => role switch
    {
        GroupRole.Owner => [ManifestPermission.Administer, ManifestPermission.Export],
        _ => [],
    };

    /// <summary>
    /// Create a new user's personal group in memory.
    /// </summary>
    /// <param name="user">The user the group belongs to.</param>
    /// <param name="now">Current time.</param>
    /// <returns>The unpersisted personal group.</returns>
    public static Group CreatePersonalGroup(AliasVaultUser user, DateTime now)
    {
        var group = new Group
        {
            Id = Guid.NewGuid(),
            Name = user.UserName ?? "Personal",
            Type = GroupType.Personal,
            CreatedAt = now,
            UpdatedAt = now,
        };

        user.PersonalGroupId = group.Id;
        return group;
    }

    /// <summary>
    /// Check whether a user is on a shared group's membership roster.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="groupId">The shared group ID.</param>
    /// <param name="userId">The user ID.</param>
    /// <returns>True when the user is a member of the group.</returns>
    public static async Task<bool> IsSharedGroupMemberAsync(AliasServerDbContext context, Guid groupId, string userId)
    {
        return await context.GroupMembers.AnyAsync(m => m.GroupId == groupId && m.UserId == userId && m.Group.Type == GroupType.Shared);
    }

    /// <summary>
    /// Check whether a user owns a <see cref="GroupType.Shared"/> group.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="groupId">The shared group ID.</param>
    /// <param name="userId">The user ID.</param>
    /// <returns>False when the group does not exist, is not a shared group, or the user does not own it.</returns>
    public static async Task<bool> IsSharedGroupOwnerAsync(AliasServerDbContext context, Guid groupId, string userId)
    {
        return await context.GroupMembers.AnyAsync(m => m.GroupId == groupId && m.UserId == userId && m.Role == GroupRole.Owner && m.Group.Type == GroupType.Shared);
    }

    /// <summary>
    /// Create the owner's membership row for a group in memory.
    /// </summary>
    /// <param name="group">The group.</param>
    /// <param name="userId">The owning user.</param>
    /// <param name="now">Current time.</param>
    /// <returns>The unpersisted membership.</returns>
    public static GroupMember CreateOwnerMembership(Group group, string userId, DateTime now)
    {
        return new GroupMember
        {
            Id = Guid.NewGuid(),
            GroupId = group.Id,
            UserId = userId,
            Role = GroupRole.Owner,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    /// <summary>
    /// The manifests owned by a <see cref="GroupType.Shared"/> group, i.e. every manifest that is somebody's shared
    /// vault rather than somebody's personal one.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <returns>Query over the shared manifests.</returns>
    public static IQueryable<VaultManifest> SharedManifests(AliasServerDbContext context)
    {
        return context.VaultManifests.Where(m => m.OwnerGroup.Type == GroupType.Shared);
    }

    /// <summary>
    /// Get the id of the user's personal group, the group owning everything that is theirs alone. Every user has
    /// exactly one, created with the account and enforced by the unique <c>UX_AliasVaultUsers_PersonalGroupId</c>.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="userId">The user.</param>
    /// <returns>The personal group id, or null when the user does not exist.</returns>
    public static async Task<Guid?> GetPersonalGroupIdAsync(AliasServerDbContext context, string userId)
    {
        return await context.AliasVaultUsers.Where(u => u.Id == userId).Select(u => (Guid?)u.PersonalGroupId).FirstOrDefaultAsync();
    }

    /// <summary>
    /// Get the personal manifest of a personal group, i.e. the manifest a user's personal keys and personal aliases
    /// are scoped to.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="personalGroupId">The user's personal group.</param>
    /// <returns>The personal manifest id, or null when the group has none.</returns>
    public static async Task<Guid?> GetPersonalManifestIdAsync(AliasServerDbContext context, Guid personalGroupId)
    {
        return await context.VaultManifests.Where(m => m.OwnerGroupId == personalGroupId).Select(m => (Guid?)m.ManifestId).FirstOrDefaultAsync();
    }

    /// <summary>
    /// Get the group each manifest's aliases are charged to: the personal group of the manifest's owner, so an account has one
    /// allowance for its personal manifest and every shared manifest it owns.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="manifestIds">The manifests to get the quota group of.</param>
    /// <returns>Manifest id to quota group id.</returns>
    public static async Task<Dictionary<Guid, Guid>> GetQuotaGroupsAsync(AliasServerDbContext context, IEnumerable<Guid> manifestIds)
    {
        var ids = manifestIds.Distinct().ToList();
        if (ids.Count == 0)
        {
            return [];
        }

        return await context.VaultManifests
            .Where(m => ids.Contains(m.ManifestId))
            .Select(m => new { m.ManifestId, QuotaGroupId = context.GroupMembers.Where(g => g.GroupId == m.OwnerGroupId && g.Role == GroupRole.Owner).Select(g => (Guid?)g.User.PersonalGroupId).FirstOrDefault() ?? m.OwnerGroupId })
            .ToDictionaryAsync(m => m.ManifestId, m => m.QuotaGroupId);
    }
}
