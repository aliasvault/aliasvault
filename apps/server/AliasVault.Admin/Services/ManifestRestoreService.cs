//-----------------------------------------------------------------------
// <copyright file="ManifestRestoreService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Services;

using AliasServerDb;
using AliasServerDb.Extensions;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Makes an earlier revision of a personal or shared manifest the current one again.
/// </summary>
public static class ManifestRestoreService
{
    /// <summary>
    /// Archives the current revision and puts the earlier one in its place under a new, higher revision number, so clients pull it.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="manifestId">The manifest.</param>
    /// <param name="revisionNumber">The earlier revision to restore.</param>
    /// <returns>The new revision number, or the error to show.</returns>
    public static async Task<(long NewRevisionNumber, string? Error)> RestoreAsync(AliasServerDbContext context, Guid manifestId, long revisionNumber)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync<(long, string?)>(async () =>
        {
            context.ChangeTracker.Clear();
            await using var transaction = await context.Database.BeginTransactionAsync();

            // The lock every vault write takes, so a push cannot land in between.
            await context.Database.LockManifestRevisionsAsync(manifestId);
            var current = await context.VaultManifests.FindAsync(manifestId);
            var earlier = await context.VaultManifestsHistory.FindAsync(manifestId, revisionNumber);
            if (current is null || earlier is null)
            {
                return (0, "This revision does not exist anymore.");
            }

            // Crossing storage formats leaves the account with a vault its keys cannot open.
            if (current.StorageFormat != earlier.StorageFormat)
            {
                return (0, "This revision is in a different vault storage format than the current one and cannot be restored. Restoring it would leave the vault impossible to open.");
            }

            var newRevisionNumber = current.RevisionNumber + 1;
            if (current.HasContent)
            {
                context.VaultManifestsHistory.Add(VaultManifestsHistory.CreateFrom(current));
            }

            current.CopyPayloadFrom(earlier);
            current.RevisionNumber = newRevisionNumber;

            // The restored revision moves out of history and takes its blob references along.
            context.VaultManifestsHistory.Remove(earlier);
            await context.SaveChangesAsync();
            await context.VaultBlobReferences.Where(r => r.ManifestId == manifestId && r.RevisionNumber == revisionNumber)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.RevisionNumber, newRevisionNumber));

            await transaction.CommitAsync();
            return (newRevisionNumber, null);
        });
    }
}
