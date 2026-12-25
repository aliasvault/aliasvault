//-----------------------------------------------------------------------
// <copyright file="UsernameChangeService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Auth;

using AliasServerDb;
using AliasServerDb.Extensions;
using AliasServerDb.Factories;
using AliasVault.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Changes the username of an account.
/// </summary>
/// <param name="dbContextFactory">AliasServerDbContext factory.</param>
public class UsernameChangeService(IAliasServerDbContextFactory dbContextFactory)
{
    /// <summary>
    /// The period the change limit covers.
    /// </summary>
    public static readonly TimeSpan LimitWindow = TimeSpan.FromDays(7);

    /// <summary>
    /// Take a transaction-scoped lock on a user's username, so nothing that relies on it interleaves with a change of it.
    /// </summary>
    /// <param name="context">The database context holding the transaction.</param>
    /// <param name="userId">The user id.</param>
    /// <returns>Task.</returns>
    public static Task LockUsernameAsync(AliasServerDbContext context, string userId) => context.Database.AdvisoryLockAsync($"username-change:{userId}");

    /// <summary>
    /// Checks whether the user is allowed to change their username right now.
    /// </summary>
    /// <param name="userId">The user id.</param>
    /// <param name="maxChangesPerWeek">Maximum changes per week; 0 disables username changes.</param>
    /// <returns>The error code, or null when allowed.</returns>
    public async Task<ApiErrorCode?> CheckUserMayChangeAsync(string userId, int maxChangesPerWeek)
    {
        if (maxChangesPerWeek <= 0)
        {
            return ApiErrorCode.USERNAME_CHANGE_DISABLED;
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        var since = DateTime.UtcNow - LimitWindow;
        var recentChanges = await context.UserNameChangeHistory.CountAsync(h => h.UserId == userId && !h.ChangedByAdmin && h.ChangedAt >= since);
        return recentChanges >= maxChangesPerWeek ? ApiErrorCode.USERNAME_CHANGE_LIMIT_REACHED : null;
    }

    /// <summary>
    /// Whether the username is available: it differs from the current one and no other account uses it.
    /// </summary>
    /// <param name="userId">The user id.</param>
    /// <param name="newUsername">The new username, normalized.</param>
    /// <returns>USERNAME_ALREADY_IN_USE, or null when available.</returns>
    public async Task<ApiErrorCode?> CheckAvailableAsync(string userId, string newUsername)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync();
        var currentUsername = await context.AliasVaultUsers.Where(u => u.Id == userId).Select(u => u.UserName).FirstOrDefaultAsync();
        if (currentUsername == newUsername || await UsernameValidator.IsTakenAsync(context, newUsername, userId))
        {
            return ApiErrorCode.USERNAME_ALREADY_IN_USE;
        }

        return null;
    }

    /// <summary>
    /// Changes the username when the user changes it themselves; applies the weekly limit and ends all other sessions.
    /// </summary>
    /// <param name="userId">The user id.</param>
    /// <param name="newUsername">The new username.</param>
    /// <param name="maxChangesPerWeek">Maximum changes per week; 0 disables username changes.</param>
    /// <param name="keepRefreshTokenId">Refresh token of the current session, which stays valid.</param>
    /// <returns>The result.</returns>
    public Task<UsernameChangeResult> ChangeByUserAsync(string userId, string newUsername, int maxChangesPerWeek, Guid keepRefreshTokenId) => ChangeAsync(userId, newUsername, false, maxChangesPerWeek, keepRefreshTokenId);

    /// <summary>
    /// Changes the username when an admin changes it; no limit applies and all sessions end.
    /// </summary>
    /// <param name="userId">The user id.</param>
    /// <param name="newUsername">The new username.</param>
    /// <returns>The result.</returns>
    public Task<UsernameChangeResult> ChangeByAdminAsync(string userId, string newUsername) => ChangeAsync(userId, newUsername, true, 0, Guid.Empty);

    /// <summary>
    /// Validates and saves a username change in one transaction.
    /// </summary>
    /// <param name="userId">The user id.</param>
    /// <param name="requestedUsername">The new username.</param>
    /// <param name="byAdmin">Whether an admin makes the change.</param>
    /// <param name="maxChangesPerWeek">Maximum changes per week; ignored for admins.</param>
    /// <param name="keepRefreshTokenId">Refresh token that stays valid, or <see cref="Guid.Empty"/> for none.</param>
    /// <returns>The result.</returns>
    private async Task<UsernameChangeResult> ChangeAsync(string userId, string requestedUsername, bool byAdmin, int maxChangesPerWeek, Guid keepRefreshTokenId)
    {
        var newUsername = UsernameHelper.NormalizeUsername(requestedUsername);
        var formatError = UsernameValidator.ValidateFormat(newUsername);
        if (formatError is not null)
        {
            return UsernameChangeResult.Failed(formatError.Value);
        }

        if (!byAdmin && maxChangesPerWeek <= 0)
        {
            return UsernameChangeResult.Failed(ApiErrorCode.USERNAME_CHANGE_DISABLED);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        var strategy = context.Database.CreateExecutionStrategy();
        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                await using var writeContext = await dbContextFactory.CreateDbContextAsync();
                await using var transaction = await writeContext.Database.BeginTransactionAsync();

                // Lock per user, so two concurrent requests cannot both pass the weekly limit.
                await LockUsernameAsync(writeContext, userId);

                var user = await writeContext.AliasVaultUsers.FirstOrDefaultAsync(u => u.Id == userId);
                if (user is null)
                {
                    return UsernameChangeResult.Failed(ApiErrorCode.USER_NOT_FOUND);
                }

                var oldUsername = user.UserName ?? string.Empty;
                if (oldUsername == newUsername)
                {
                    return UsernameChangeResult.Failed(ApiErrorCode.USERNAME_ALREADY_IN_USE);
                }

                var now = DateTime.UtcNow;
                if (!byAdmin)
                {
                    var since = now - LimitWindow;
                    var recentChanges = await writeContext.UserNameChangeHistory.CountAsync(h => h.UserId == userId && !h.ChangedByAdmin && h.ChangedAt >= since);
                    if (recentChanges >= maxChangesPerWeek)
                    {
                        return UsernameChangeResult.Failed(ApiErrorCode.USERNAME_CHANGE_LIMIT_REACHED);
                    }
                }

                if (await UsernameValidator.IsTakenAsync(writeContext, newUsername, userId))
                {
                    return UsernameChangeResult.Failed(ApiErrorCode.USERNAME_ALREADY_IN_USE);
                }

                // Accounts from before 0.26.0 have no SrpIdentity and log in with the username instead; store the old one so login keeps working.
                if (string.IsNullOrEmpty(user.SrpIdentity))
                {
                    user.SrpIdentity = oldUsername.ToLowerInvariant();
                }

                var normalizedUpper = newUsername.ToUpperInvariant();
                user.UserName = newUsername;
                user.NormalizedUserName = normalizedUpper;
                user.Email = newUsername;
                user.NormalizedEmail = normalizedUpper;
                user.ConcurrencyStamp = Guid.NewGuid().ToString();
                user.UpdatedAt = now;

                // The personal group is named after the username, so rename it too.
                var personalGroup = await writeContext.Groups.FirstOrDefaultAsync(g => g.Id == user.PersonalGroupId);
                if (personalGroup is not null && personalGroup.Name == oldUsername)
                {
                    personalGroup.Name = newUsername;
                    personalGroup.UpdatedAt = now;
                }

                writeContext.UserNameChangeHistory.Add(new UserNameChangeHistory
                {
                    Id = Guid.NewGuid(),
                    UserId = userId,
                    OldUsername = UsernameHelper.NormalizeUsername(oldUsername),
                    NewUsername = newUsername,
                    ChangedByAdmin = byAdmin,
                    ChangedAt = now,
                });

                await writeContext.SaveChangesAsync();

                // Vault sharing: others certified this account's key under the old username, so they have to verify the account again.
                await writeContext.UserKeyCertifications.Where(c => c.SubjectUserId == userId).ExecuteDeleteAsync();

                // End all other sessions, so other devices have to log in with the new username.
                var revoked = await writeContext.AliasVaultUserRefreshTokens.Where(t => t.UserId == userId && t.Id != keepRefreshTokenId).ExecuteDeleteAsync();

                await transaction.CommitAsync();
                return new UsernameChangeResult(null, oldUsername, newUsername, revoked);
            });
        }
        catch (DbUpdateException)
        {
            // A concurrent request took the same username first.
            return UsernameChangeResult.Failed(ApiErrorCode.USERNAME_ALREADY_IN_USE);
        }
    }
}
