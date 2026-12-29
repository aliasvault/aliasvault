//-----------------------------------------------------------------------
// <copyright file="EmailAliasOwnershipService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Auth;

using AliasServerDb;
using AliasServerDb.Models;
using AliasVault.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Records which manifest email aliases move to, and who had them before.
/// </summary>
/// <param name="authLoggingService">Auth logging service.</param>
public class EmailAliasOwnershipService(AuthLoggingService authLoggingService)
{
    /// <summary>
    /// Gets the user behind a manifest: the account of a personal one, the owner of a shared one.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="manifestId">The manifest.</param>
    /// <returns>The user id, or null when there is none.</returns>
    public static async Task<string?> GetManifestOwnerIdAsync(AliasServerDbContext context, Guid manifestId)
    {
        return await context.VaultManifests
            .Where(m => m.ManifestId == manifestId)
            .Select(m => context.AliasVaultUsers.Where(u => u.PersonalGroupId == m.OwnerGroupId).Select(u => u.Id).FirstOrDefault()
                ?? context.GroupMembers.Where(g => g.GroupId == m.OwnerGroupId && g.Role == GroupRole.Owner).Select(g => g.UserId).FirstOrDefault())
            .FirstOrDefaultAsync();
    }

    /// <summary>
    /// Describes a shared manifest that is about to go: its owner, everybody who is or was in it, and its aliases.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="manifestId">The shared manifest.</param>
    /// <returns>The metadata for its log entry.</returns>
    public static async Task<SharingLogMetadata> DescribeSharedManifestAsync(AliasServerDbContext context, Guid manifestId)
    {
        var members = await context.GroupMembers.Where(g => context.VaultManifests.Any(m => m.ManifestId == manifestId && m.OwnerGroupId == g.GroupId)).Select(g => new { g.UserId, g.Role }).ToListAsync();
        return new SharingLogMetadata
        {
            ManifestId = manifestId,
            OwnerUserId = members.Find(m => m.Role == GroupRole.Owner)?.UserId,
            FormerUserIds = (await GetLoggedUserIdsAsync(context, manifestId)).Except(members.Select(m => m.UserId)).ToList(),
            MemberUserIds = members.Where(m => m.Role != GroupRole.Owner).Select(m => m.UserId).ToList(),
            EmailClaimIds = await context.EmailClaims.Where(c => c.VaultManifestId == manifestId).Select(c => c.Id).ToListAsync(),
        };
    }

    /// <summary>
    /// Records that aliases moved to another manifest, with one entry per manifest they came from.
    /// </summary>
    /// <param name="context">The database context, saved by the caller.</param>
    /// <param name="user">The account the entry is logged for.</param>
    /// <param name="eventType">The event type.</param>
    /// <param name="moved">The moved claims with their previous manifest.</param>
    /// <param name="targetManifestId">The manifest they moved to.</param>
    /// <returns>Task.</returns>
    public async Task LogMovedAsync(AliasServerDbContext context, AliasVaultUser user, AuthEventType eventType, IEnumerable<(Guid ClaimId, Guid? SourceManifestId)> moved, Guid targetManifestId)
    {
        var targetOwnerId = await GetManifestOwnerIdAsync(context, targetManifestId);
        foreach (var source in moved.GroupBy(m => m.SourceManifestId))
        {
            authLoggingService.AddSharingEvent(context, user, eventType, new SharingLogMetadata
            {
                ManifestId = source.Key,
                OwnerUserId = source.Key is Guid sourceId ? await GetManifestOwnerIdAsync(context, sourceId) : null,
                EmailClaimIds = source.Select(m => m.ClaimId).ToList(),
                TargetManifestId = targetManifestId,
                TargetOwnerUserId = targetOwnerId,
                ByAdmin = eventType == AuthEventType.EmailAliasAdminTransfer,
            });
        }
    }

    /// <summary>
    /// Gets everybody the log entries about a shared manifest name.
    /// </summary>
    private static async Task<List<string>> GetLoggedUserIdsAsync(AliasServerDbContext context, Guid manifestId)
    {
        var asSource = new SharingLogMetadata { ManifestId = manifestId }.ToJson();
        var asTarget = new SharingLogMetadata { TargetManifestId = manifestId }.ToJson();
        var entries = await context.AuthLogs
            .Where(l => l.Metadata != null && (EF.Functions.JsonContains(l.Metadata, asSource) || EF.Functions.JsonContains(l.Metadata, asTarget)))
            .Select(l => new { l.UserId, l.Metadata })
            .ToListAsync();
        return entries.SelectMany(l => SharingLogMetadata.FromJson(l.Metadata!).GetUserIds().Append(l.UserId)).OfType<string>().Distinct().ToList();
    }
}
