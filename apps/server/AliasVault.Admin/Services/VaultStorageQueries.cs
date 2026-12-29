//-----------------------------------------------------------------------
// <copyright file="VaultStorageQueries.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Services;

using AliasServerDb;
using AliasServerDb.Models;
using AliasServerDb.Retention;
using AliasVault.Admin.Main.Models;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Composable queries for the storage a vault occupies across all manifests, data buckets and blob objects.
/// </summary>
public static class VaultStorageQueries
{
    /// <summary>
    /// Projects each manifest with the kilobytes it occupies: every revision of it and its data buckets, plus its blob objects.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <returns>A query over manifests with their storage.</returns>
    public static IQueryable<ManifestStorage> ManifestStorage(this AliasServerDbContext context)
    {
        return context.VaultManifests.Select(m => new ManifestStorage
        {
            ManifestId = m.ManifestId,
            OwnerGroupId = m.OwnerGroupId,
            StorageKb = m.FileSize
                + context.VaultManifestsHistory.Where(h => h.ManifestId == m.ManifestId).Sum(h => (long)h.FileSize)
                + ((context.VaultDataBuckets.Where(b => b.ManifestId == m.ManifestId).Sum(b => (long)b.EncryptedData.Length)
                    + context.VaultDataBucketsHistory.Where(b => b.ManifestId == m.ManifestId).Sum(b => (long)b.EncryptedData.Length)
                    + context.VaultBlobObjects.Where(b => b.ManifestId == m.ManifestId).Sum(b => (long)b.SizeBytes)) / 1024),
        });
    }

    /// <summary>
    /// Projects each user with the usage that counts towards them: their personal vault and the shared folders they own.
    /// </summary>
    /// <param name="users">The users to project.</param>
    /// <param name="context">The database context the users query belongs to.</param>
    /// <returns>A query over users with their vault storage.</returns>
    public static IQueryable<UserWithVaultStorage> WithVaultStorage(this IQueryable<AliasVaultUser> users, AliasServerDbContext context)
    {
        var storage = context.ManifestStorage();
        return users.Select(u => new UserWithVaultStorage
        {
            User = u,
            VaultStorageKb = context.GroupMembers.Where(g => g.UserId == u.Id && g.Role == GroupRole.Owner).Join(storage, g => g.GroupId, s => s.OwnerGroupId, (g, s) => s.StorageKb).Sum(),
            CredentialCount = context.GroupMembers.Where(g => g.UserId == u.Id && g.Role == GroupRole.Owner).Join(context.VaultManifests, g => g.GroupId, m => m.OwnerGroupId, (g, m) => m.CredentialsCount).Sum(),
            AliasCount = context.GroupMembers.Where(g => g.UserId == u.Id && g.Role == GroupRole.Owner).Join(context.EmailClaims, g => g.GroupId, c => c.VaultManifest!.OwnerGroupId, (g, c) => c.State).Count(s => s != EmailClaimState.Removed),
            SharedFolderCount = context.GroupMembers.Count(g => g.UserId == u.Id && g.Role == GroupRole.Owner && g.Group.Type == GroupType.Shared),
        });
    }

    /// <summary>
    /// Loads the storage breakdown of a personal vault or shared folder: every manifest and bucket revision its group owns
    /// plus the blob objects behind them.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="ownerGroupId">The group that owns it.</param>
    /// <returns>The storage breakdown.</returns>
    public static async Task<VaultStorageOverview> GetVaultStorageAsync(AliasServerDbContext context, Guid ownerGroupId)
    {
        // Blob usage a manifest revision references, keyed by (manifest, revision). Blobs are content-addressed and
        // shared between revisions, so this is reference usage per revision.
        var blobUsageByRevision = (await context.VaultBlobReferences
                .Where(r => r.Manifest.OwnerGroupId == ownerGroupId)
                .Join(context.VaultBlobObjects, r => new { r.ManifestId, Hash = r.BlobHash }, b => new { b.ManifestId, b.Hash }, (r, b) => new { r.ManifestId, r.RevisionNumber, b.SizeBytes })
                .GroupBy(x => new { x.ManifestId, x.RevisionNumber })
                .Select(g => new { g.Key.ManifestId, g.Key.RevisionNumber, Count = g.Count(), Bytes = g.Sum(x => (long)x.SizeBytes) })
                .ToListAsync())
            .ToDictionary(x => (x.ManifestId, x.RevisionNumber), x => (x.Count, x.Bytes));

        // Manifest sizes come from the kilobytes the server records per revision rather than from the payload column,
        // which keeps this page on the same basis as the storage column in the user list.
        var currentManifests = await context.VaultManifests
            .Where(x => x.OwnerGroupId == ownerGroupId)
            .Select(x => new ManifestRevisionRow
            {
                ManifestId = x.ManifestId,
                RevisionNumber = x.RevisionNumber,
                IsCurrent = true,
                StorageFormat = x.StorageFormat,
                Version = x.Version,
                HasContent = x.ManifestBlob != null || x.VaultBlob != null,
                SizeBytes = x.FileSize * 1024L,
                CredentialsCount = x.CredentialsCount,
                EmailClaimsCount = x.EmailClaimsCount,
                Client = x.Client,
                UpdatedBy = x.UpdatedByUser!.UserName,
                Salt = x.Salt,
                Verifier = x.Verifier,
                UpdatedAt = x.UpdatedAt,
            })
            .ToListAsync();

        var historyManifests = await context.VaultManifestsHistory
            .Where(x => x.Manifest.OwnerGroupId == ownerGroupId)
            .Select(x => new ManifestRevisionRow
            {
                ManifestId = x.ManifestId,
                RevisionNumber = x.RevisionNumber,
                IsCurrent = false,
                StorageFormat = x.StorageFormat,
                Version = x.Version,
                HasContent = x.ManifestBlob != null || x.VaultBlob != null,
                SizeBytes = x.FileSize * 1024L,
                CredentialsCount = x.CredentialsCount,
                EmailClaimsCount = x.EmailClaimsCount,
                Client = x.Client,
                UpdatedBy = x.UpdatedByUser!.UserName,
                Salt = x.Salt,
                Verifier = x.Verifier,
                UpdatedAt = x.UpdatedAt,
            })
            .ToListAsync();

        var currentBuckets = await context.VaultDataBuckets
            .Where(x => x.Manifest.OwnerGroupId == ownerGroupId)
            .Select(x => new BucketRevisionRow
            {
                ManifestId = x.ManifestId,
                Category = x.Category,
                RevisionNumber = x.RevisionNumber,
                IsCurrent = true,
                SizeBytes = x.EncryptedData.Length,
                UpdatedAt = x.UpdatedAt,
            })
            .ToListAsync();

        var historyBuckets = await context.VaultDataBucketsHistory
            .Where(x => x.Bucket.Manifest.OwnerGroupId == ownerGroupId)
            .Select(x => new BucketRevisionRow
            {
                ManifestId = x.ManifestId,
                Category = x.Category,
                RevisionNumber = x.RevisionNumber,
                IsCurrent = false,
                SizeBytes = x.EncryptedData.Length,
                UpdatedAt = x.UpdatedAt,
            })
            .ToListAsync();

        List<ManifestRevisionRow> manifestRevisions = [.. currentManifests, .. historyManifests];
        foreach (var revision in manifestRevisions)
        {
            if (blobUsageByRevision.TryGetValue((revision.ManifestId, revision.RevisionNumber), out var usage))
            {
                revision.BlobCount = usage.Count;
                revision.BlobBytes = usage.Bytes;
            }
        }

        return new VaultStorageOverview
        {
            ManifestRevisions = manifestRevisions,
            BucketRevisions = [.. currentBuckets, .. historyBuckets],
            BlobCategories = await GetBlobCategoryUsageAsync(context, ownerGroupId),
        };
    }

    /// <summary>
    /// Aggregates the blob objects of a vault per category, separating out the ones no manifest revision references anymore.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="ownerGroupId">The group that owns the manifests the blob objects belong to.</param>
    /// <returns>Usage per blob category.</returns>
    private static async Task<List<VaultBlobCategoryUsage>> GetBlobCategoryUsageAsync(AliasServerDbContext context, Guid ownerGroupId)
    {
        var totals = await context.VaultBlobObjects
            .Where(b => b.Manifest.OwnerGroupId == ownerGroupId)
            .GroupBy(b => b.Category)
            .Select(g => new { Category = g.Key, Count = g.Count(), Bytes = g.Sum(x => (long)x.SizeBytes) })
            .ToListAsync();

        var unreferenced = (await VaultBlobRetentionPolicy.Unreferenced(context.VaultBlobObjects.Where(b => b.Manifest.OwnerGroupId == ownerGroupId), context.VaultBlobReferences)
                .GroupBy(b => b.Category)
                .Select(g => new { Category = g.Key, Count = g.Count(), Bytes = g.Sum(x => (long)x.SizeBytes) })
                .ToListAsync())
            .ToDictionary(x => x.Category, x => (x.Count, x.Bytes));

        return totals
            .OrderBy(x => x.Category, StringComparer.Ordinal)
            .Select(x => new VaultBlobCategoryUsage
            {
                Category = x.Category,
                ObjectCount = x.Count,
                SizeBytes = x.Bytes,
                UnreferencedCount = unreferenced.TryGetValue(x.Category, out var o) ? o.Count : 0,
                UnreferencedBytes = unreferenced.TryGetValue(x.Category, out var b) ? b.Bytes : 0,
            })
            .ToList();
    }
}
