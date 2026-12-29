//-----------------------------------------------------------------------
// <copyright file="AccountDeletionService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Auth;

using AliasServerDb;
using AliasServerDb.Extensions;
using AliasServerDb.Models;
using AliasVault.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Deletes accounts, for the user themselves and for the admin.
/// </summary>
/// <remarks>
/// An account is never allowed to be deleted while that would take data away from someone else (e.g. has an active shared folder).
/// </remarks>
/// <param name="timeProvider">Time provider.</param>
/// <param name="authLoggingService">Auth logging service.</param>
public class AccountDeletionService(TimeProvider timeProvider, AuthLoggingService authLoggingService)
{
    /// <summary>
    /// Checks whether the account may be deleted right now.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="userId">The user id.</param>
    /// <returns>The error code, or null when allowed.</returns>
    public async Task<ApiErrorCode?> CheckUserMayDeleteAsync(AliasServerDbContext context, string userId)
    {
        return await FindRefusalAsync(context, userId, await context.OwnedGroupIds(userId, GroupType.Shared).ToListAsync());
    }

    /// <summary>
    /// Deletes the account with its personal vault and the shared manifests it owns alone, unless a check refuses it.
    /// Anything else the caller added to the context is saved in the same transaction.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="userId">The user id.</param>
    /// <param name="byAdmin">Whether an admin does this instead of the user.</param>
    /// <returns>The error code the deletion was refused with, or null once the account is deleted.</returns>
    public async Task<ApiErrorCode?> DeleteAsync(AliasServerDbContext context, string userId, bool byAdmin = false)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await context.Database.BeginTransactionAsync();

            /*
             * Lock the account row first. Adding a membership, invitation or grant for this account takes a key share lock on
             * it through the foreign key, so none can be added between the check below and the commit.
             */
            await context.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM \"AliasVaultUsers\" WHERE \"Id\" = {userId} FOR UPDATE");

            var ownedSharedGroupIds = await context.OwnedGroupIds(userId, GroupType.Shared).ToListAsync();
            var refusal = await FindRefusalAsync(context, userId, ownedSharedGroupIds);
            if (refusal is not null)
            {
                return refusal;
            }

            var user = await context.AliasVaultUsers.FirstOrDefaultAsync(u => u.Id == userId);
            if (user is null)
            {
                return ApiErrorCode.USER_NOT_FOUND;
            }

            // The 2FA tokens have no foreign key to the user, so they are deleted explicitly.
            await context.UserTokens.Where(t => t.UserId == userId).ExecuteDeleteAsync();

            /*
             * The shared manifests this account owns have nobody else in them by now. Their key rows reference the manifest
             * without a cascading foreign key; the rest (members, invitations, delivery keys) cascades from the group.
             */
            if (ownedSharedGroupIds.Count > 0)
            {
                var ownedManifestIds = await context.VaultManifests
                    .Where(m => ownedSharedGroupIds.Contains(m.OwnerGroupId))
                    .Select(m => m.ManifestId)
                    .ToListAsync();

                // Former members may have brought in aliases, so record what the folders held.
                foreach (var manifestId in ownedManifestIds)
                {
                    var metadata = await EmailAliasOwnershipService.DescribeSharedManifestAsync(context, manifestId);
                    authLoggingService.AddSharingEvent(context, user, AuthEventType.SharedManifestDeletion, metadata with { ByAdmin = byAdmin });
                }

                await context.VaultManifestAccessKeys.Where(k => ownedManifestIds.Contains(k.VaultManifestId)).ExecuteDeleteAsync();
                await context.Groups.Where(g => ownedSharedGroupIds.Contains(g.Id) && g.Type == GroupType.Shared).ExecuteDeleteAsync();
            }

            if (!byAdmin)
            {
                authLoggingService.AddAuthEventSuccess(context, user, AuthEventType.AccountDeletion);
            }

            // Delete the user and their personal group in one save, the user first as it references the group.
            var personalGroup = await context.Groups.FirstAsync(g => g.Id == user.PersonalGroupId);
            context.AliasVaultUsers.Remove(user);
            context.Groups.Remove(personalGroup);
            await context.SaveChangesAsync();

            await transaction.CommitAsync();
            return null;
        });
    }

    /// <summary>
    /// Checks whether the account may be deleted right now, given the shared groups it owns.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="userId">The user id.</param>
    /// <param name="ownedSharedGroupIds">The shared groups the user owns.</param>
    /// <returns>The error code, or null when allowed.</returns>
    private async Task<ApiErrorCode?> FindRefusalAsync(AliasServerDbContext context, string userId, List<Guid> ownedSharedGroupIds)
    {
        // A shared manifest somebody else is in or invited to has to be emptied or deleted by its owner first explicitly.
        if (ownedSharedGroupIds.Count > 0)
        {
            var invitationCutoff = timeProvider.GetUtcNow().UtcDateTime - VaultManifestInvitation.Lifetime;
            var othersAreIn = await context.GroupMembers.AnyAsync(m => ownedSharedGroupIds.Contains(m.GroupId) && m.UserId != userId);
            var othersAreInvited = await context.VaultManifestInvitations
                .AnyAsync(i => ownedSharedGroupIds.Contains(i.GroupId) && i.State == VaultManifestInvitationState.Pending && i.CreatedAt >= invitationCutoff);
            if (othersAreIn || othersAreInvited)
            {
                return ApiErrorCode.ACCOUNT_DELETION_SHARED_MANIFESTS_IN_USE;
            }
        }

        return null;
    }
}
