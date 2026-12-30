//-----------------------------------------------------------------------
// <copyright file="UserWithVaultStorage.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Main.Models;

using AliasServerDb;

/// <summary>
/// A user together with the usage that counts towards them.
/// </summary>
public sealed class UserWithVaultStorage
{
    /// <summary>
    /// Gets the user.
    /// </summary>
    public AliasVaultUser User { get; init; } = null!;

    /// <summary>
    /// Gets the kilobytes that count towards the user: their personal vault and the shared folders they own, all revisions included.
    /// </summary>
    public long VaultStorageKb { get; init; }

    /// <summary>
    /// Gets the number of credentials in their personal vault and the shared folders they own.
    /// </summary>
    public int CredentialCount { get; init; }

    /// <summary>
    /// Gets the number of email aliases still carried by their personal vault and the shared folders they own.
    /// </summary>
    public int AliasCount { get; init; }

    /// <summary>
    /// Gets the number of shared folders they own.
    /// </summary>
    public int SharedFolderCount { get; init; }
}
