//-----------------------------------------------------------------------
// <copyright file="VaultUsage.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Main.Models;

/// <summary>
/// Usage totals of one or more vaults.
/// </summary>
public class VaultUsage
{
    /// <summary>
    /// Gets or sets the number of credentials in the current revisions.
    /// </summary>
    public int Credentials { get; set; }

    /// <summary>
    /// Gets or sets the number of email aliases still carried.
    /// </summary>
    public int Aliases { get; set; }

    /// <summary>
    /// Gets or sets the number of stored emails that can be decrypted.
    /// </summary>
    public int Emails { get; set; }
}
