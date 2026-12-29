//-----------------------------------------------------------------------
// <copyright file="UserUsageStatistics.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Main.Models;

/// <summary>
/// What counts towards a single user: their personal vault and the shared folders they own.
/// </summary>
public class UserUsageStatistics
{
    /// <summary>
    /// Gets or sets the usage of the personal vault.
    /// </summary>
    public VaultUsage Personal { get; set; } = new();

    /// <summary>
    /// Gets or sets the usage of the shared folders the user owns.
    /// </summary>
    public VaultUsage SharedFolders { get; set; } = new();
}
