//-----------------------------------------------------------------------
// <copyright file="ManifestStorage.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Main.Models;

/// <summary>
/// The storage a single manifest occupies.
/// </summary>
public sealed class ManifestStorage
{
    /// <summary>
    /// Gets the manifest.
    /// </summary>
    public Guid ManifestId { get; init; }

    /// <summary>
    /// Gets the group that owns the manifest.
    /// </summary>
    public Guid OwnerGroupId { get; init; }

    /// <summary>
    /// Gets the kilobytes the manifest occupies, all revisions, data buckets and blob objects included.
    /// </summary>
    public long StorageKb { get; init; }
}
