//-----------------------------------------------------------------------
// <copyright file="SharedManifestService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Auth;

using System.Linq.Expressions;
using AliasServerDb;
using AliasServerDb.Extensions;
using AliasServerDb.Models;
using AliasVault.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Deletes shared manifests and takes people out of them, for their owner and for an admin.
/// </summary>
/// <param name="authLoggingService">Auth logging service.</param>
/// <param name="timeProvider">Time provider.</param>
public class SharedManifestService(AuthLoggingService authLoggingService, TimeProvider timeProvider)
{
    /// <summary>
    /// Take a transaction-scoped lock on a group's roster.
    /// </summary>
    /// <param name="context">Database context, inside an open transaction.</param>
    /// <param name="groupId">The group.</param>
    /// <returns>A task that completes once the lock is held.</returns>
    public static Task LockGroupMembersAsync(AliasServerDbContext context, Guid groupId) => context.Database.AdvisoryLockAsync($"group-members:{groupId}");

    /// <summary>
    /// Take a transaction-scoped lock on a manifest's grants. Taken after the group's member lock.
    /// </summary>
    /// <param name="context">Database context, inside an open transaction.</param>
    /// <param name="manifestId">The shared manifest.</param>
    /// <returns>A task that completes once the lock is held.</returns>
    public static Task LockManifestGrantsAsync(AliasServerDbContext context, Guid manifestId) => context.Database.AdvisoryLockAsync($"manifest-grants:{manifestId}");

    /// <summary>
    /// Deletes a shared manifest with its grants, keys and open invitations, and its group. Its aliases go to its owner.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="manifestId">The shared manifest.</param>
    /// <param name="contentsMoved">Whether the contents moved to the owner's personal manifest, which is refused while anybody else is in it or invited.</param>
    /// <param name="byAdmin">Whether an admin does this instead of the owner.</param>
    /// <returns>The error code, or null once deleted.</returns>
    public async Task<ApiErrorCode?> DeleteAsync(AliasServerDbContext context, Guid manifestId, bool contentsMoved = false, bool byAdmin = false)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync<ApiErrorCode?>(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync();
            if (await GetGroupIdAsync(context, manifestId) is not Guid groupId)
            {
                return ApiErrorCode.SHARED_MANIFEST_NOT_FOUND;
            }

            await LockGroupMembersAsync(context, groupId);
            var manifest = await context.VaultManifests.FirstOrDefaultAsync(m => m.ManifestId == manifestId);
            if (manifest is null)
            {
                return ApiErrorCode.SHARED_MANIFEST_NOT_FOUND;
            }

            // Checked under the member lock that inviting and accepting take too, so nobody can join while it is deleted.
            var cutoff = timeProvider.GetUtcNow().UtcDateTime - VaultManifestInvitation.Lifetime;
            if (contentsMoved && (await context.GroupMembers.AnyAsync(m => m.GroupId == groupId && m.Role != GroupRole.Owner) || await context.VaultManifestInvitations.AnyAsync(i => i.GroupId == groupId && i.State == VaultManifestInvitationState.Pending && i.CreatedAt >= cutoff)))
            {
                return ApiErrorCode.SHARED_MANIFEST_IN_USE;
            }

            if (!await HandAliasesToOwnerAsync(context, groupId, manifestId, contentsMoved, byAdmin))
            {
                return ApiErrorCode.VAULT_KEY_NOT_FOUND;
            }

            foreach (var invitation in await context.VaultManifestInvitations.Where(i => i.VaultManifestId == manifestId && i.State == VaultManifestInvitationState.Pending).ToListAsync())
            {
                invitation.Close(VaultManifestInvitationState.Revoked, timeProvider.GetUtcNow().UtcDateTime);
            }

            await CarryOverUsageCountersAsync(context, groupId);

            // Key rows reference the manifest without a cascading foreign key, so they are deleted explicitly.
            await context.VaultManifestAccessKeys.Where(k => k.VaultManifestId == manifestId).ExecuteDeleteAsync();
            context.VaultManifests.Remove(manifest);
            await context.SaveChangesAsync();

            // The group exists for its shared manifest; memberships, invitations and quota rows cascade from it.
            if (!await context.VaultManifests.AnyAsync(m => m.OwnerGroupId == groupId))
            {
                await context.Groups.Where(g => g.Id == groupId && g.Type == GroupType.Shared).ExecuteDeleteAsync();
            }

            await transaction.CommitAsync();
            return null;
        });
    }

    /// <summary>
    /// Takes a member out of a shared manifest: closes their open invitation, and removes their grant and membership.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="manifestId">The shared manifest.</param>
    /// <param name="userId">The member losing access, never the owner.</param>
    /// <param name="actor">The user who does this, or null for an admin.</param>
    /// <returns>The error code, or null once removed.</returns>
    public async Task<ApiErrorCode?> RemoveMemberAsync(AliasServerDbContext context, Guid manifestId, string userId, AliasVaultUser? actor)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync<ApiErrorCode?>(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync();
            if (await GetGroupIdAsync(context, manifestId) is not Guid groupId)
            {
                return ApiErrorCode.SHARED_MANIFEST_NOT_FOUND;
            }

            await LockGroupMembersAsync(context, groupId);
            await LockManifestGrantsAsync(context, manifestId);

            var owner = await GetOwnerAsync(context, groupId);
            if (owner?.Id == userId)
            {
                return ApiErrorCode.CANNOT_REVOKE_OWN_ACCESS;
            }

            var grants = context.VaultManifestAccessKeys.Where(k => k.VaultManifestId == manifestId && k.Type == ManifestKeyType.GrantKey);
            if (await grants.AnyAsync(k => k.UserId == userId) && !await grants.AnyAsync(k => k.UserId != userId))
            {
                return ApiErrorCode.LAST_MANIFEST_GRANT_HOLDER;
            }

            foreach (var invitation in await context.VaultManifestInvitations.Where(i => i.VaultManifestId == manifestId && i.InviteeUserId == userId && i.State == VaultManifestInvitationState.Pending).ToListAsync())
            {
                invitation.Close(VaultManifestInvitationState.Revoked, timeProvider.GetUtcNow().UtcDateTime);
            }

            // The group is the people the shared manifest is shared with, so losing access to it is leaving the group.
            var removed = await grants.Where(k => k.UserId == userId).ExecuteDeleteAsync();
            removed += await context.GroupMembers
                .Where(m => m.GroupId == groupId && m.UserId == userId && m.Role != GroupRole.Owner)
                .Where(m => !context.VaultManifestAccessKeys.Any(k => k.UserId == userId && k.Type == ManifestKeyType.GrantKey && context.VaultManifests.Any(v => v.ManifestId == k.VaultManifestId && v.OwnerGroupId == groupId)))
                .ExecuteDeleteAsync();

            // Only somebody who was in it is logged: the history decides who may get an alias back, and an invitee never had access.
            if (removed > 0)
            {
                var eventType = actor?.Id == userId ? AuthEventType.SharedManifestLeave : AuthEventType.SharedManifestAccessRevocation;
                var claimIds = await context.EmailClaims.Where(c => c.VaultManifestId == manifestId).Select(c => c.Id).ToListAsync();
                authLoggingService.AddSharingEvent(context, actor ?? owner, eventType, new SharingLogMetadata { ManifestId = manifestId, OwnerUserId = owner?.Id, MemberUserIds = [userId], EmailClaimIds = claimIds, ByAdmin = actor is null });
            }

            await context.SaveChangesAsync();
            await transaction.CommitAsync();
            return null;
        });
    }

    /// <summary>
    /// Closes an open invitation, under the group's member lock so it never interleaves with accepting it.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="which">Selects the invitation, including whether the caller may close it.</param>
    /// <param name="state">The state it ends in.</param>
    /// <returns>The error code, or null once closed.</returns>
    public async Task<ApiErrorCode?> CloseInvitationAsync(AliasServerDbContext context, Expression<Func<VaultManifestInvitation, bool>> which, VaultManifestInvitationState state)
    {
        // Read the invitation's group only to know which lock to take; the invitation itself is read again under the lock.
        var open = context.VaultManifestInvitations.Where(i => i.State == VaultManifestInvitationState.Pending).Where(which);
        if (await open.Select(i => (Guid?)i.GroupId).FirstOrDefaultAsync() is not Guid groupId)
        {
            return ApiErrorCode.INVITATION_NOT_FOUND;
        }

        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync<ApiErrorCode?>(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync();
            await LockGroupMembersAsync(context, groupId);
            if (await open.FirstOrDefaultAsync() is not { } invitation)
            {
                return ApiErrorCode.INVITATION_NOT_FOUND;
            }

            invitation.Close(state, timeProvider.GetUtcNow().UtcDateTime);
            await context.SaveChangesAsync();
            await transaction.CommitAsync();
            return null;
        });
    }

    private static Task<Guid?> GetGroupIdAsync(AliasServerDbContext context, Guid manifestId)
    {
        return context.VaultManifests.Where(m => m.ManifestId == manifestId && m.OwnerGroup.Type == GroupType.Shared).Select(m => (Guid?)m.OwnerGroupId).FirstOrDefaultAsync();
    }

    private static Task<AliasVaultUser?> GetOwnerAsync(AliasServerDbContext context, Guid groupId)
    {
        return context.GroupMembers.AsNoTracking().Where(m => m.GroupId == groupId && m.Role == GroupRole.Owner).Select(m => m.User).FirstOrDefaultAsync();
    }

    /// <summary>
    /// Add the mail counters of a group that is about to go to its owner's personal group, so deleting a folder does not reset them.
    /// </summary>
    /// <param name="context">The database context, inside the open transaction.</param>
    /// <param name="groupId">The shared group.</param>
    private static async Task CarryOverUsageCountersAsync(AliasServerDbContext context, Guid groupId)
    {
        if (await GetOwnerAsync(context, groupId) is not { } owner)
        {
            return;
        }

        var sharedGroup = await context.Groups.FirstAsync(g => g.Id == groupId);
        var personalGroup = await context.Groups.FirstAsync(g => g.Id == owner.PersonalGroupId);
        personalGroup.EmailsReceived += sharedGroup.EmailsReceived;
        personalGroup.AnonymizedEmailAliasSenderCounts = personalGroup.AnonymizedEmailAliasSenderCounts.Zip(sharedGroup.AnonymizedEmailAliasSenderCounts, (a, b) => a + b).ToArray();
        await context.SaveChangesAsync();
    }

    /// <summary>
    /// Hand the aliases of a shared manifest that is about to be deleted to its owner, and log who was in it.
    /// </summary>
    /// <param name="context">The database context, inside the open transaction.</param>
    /// <param name="groupId">The group of the shared manifest.</param>
    /// <param name="manifestId">The shared manifest.</param>
    /// <param name="contentsMoved">Whether the contents moved to the owner's personal manifest; when false they are deleted.</param>
    /// <param name="byAdmin">Whether an admin does this.</param>
    /// <returns>False when the owner has no personal manifest, and nothing moved.</returns>
    private async Task<bool> HandAliasesToOwnerAsync(AliasServerDbContext context, Guid groupId, Guid manifestId, bool contentsMoved, bool byAdmin)
    {
        var owner = await GetOwnerAsync(context, groupId);
        var personalManifestId = owner is null ? null : await context.VaultManifests.Where(m => m.OwnerGroupId == owner.PersonalGroupId).Select(m => (Guid?)m.ManifestId).FirstOrDefaultAsync();
        if (personalManifestId is null && (owner is not null || contentsMoved))
        {
            return false;
        }

        // Vault writes and alias transfers take these locks too, so no alias lands in the manifest while it is deleted.
        foreach (var id in new[] { manifestId, personalManifestId }.OfType<Guid>().Order())
        {
            await context.Database.LockManifestRevisionsAsync(id);
        }

        var metadata = await EmailAliasOwnershipService.DescribeSharedManifestAsync(context, manifestId);
        authLoggingService.AddSharingEvent(context, owner, contentsMoved ? AuthEventType.SharedManifestUnshare : AuthEventType.SharedManifestDeletion, metadata with { TargetManifestId = personalManifestId, TargetOwnerUserId = owner?.Id, ByAdmin = byAdmin });

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var claims = context.EmailClaims.Where(c => c.VaultManifestId == manifestId);
        if (contentsMoved)
        {
            // The owner's client copied the private halves of the mail keys, so the mail received while it was shared stays readable.
            await context.VaultManifestDeliveryKeys.Where(k => k.VaultManifestId == manifestId).ExecuteUpdateAsync(s => s.SetProperty(k => k.VaultManifestId, personalManifestId!.Value).SetProperty(k => k.IsPrimary, false).SetProperty(k => k.UpdatedAt, now));
        }
        else
        {
            // The aliases stop with their items. The owner gets one back by using it on an item.
            await claims.ExecuteUpdateAsync(s => s.SetProperty(c => c.State, EmailClaimState.Removed));
        }

        await claims.ExecuteUpdateAsync(s => s.SetProperty(c => c.VaultManifestId, personalManifestId).SetProperty(c => c.UpdatedAt, now));
        return true;
    }
}
