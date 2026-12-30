//-----------------------------------------------------------------------
// <copyright file="SharedFolderMemberRow.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Main.Models;

/// <summary>
/// Somebody who is in a shared folder or invited to it.
/// </summary>
public sealed class SharedFolderMemberRow
{
    /// <summary>
    /// Gets the account.
    /// </summary>
    public UserDisplay User { get; init; } = new();

    /// <summary>
    /// Gets what the person is in the folder: owner, member or invited.
    /// </summary>
    public string Role { get; init; } = string.Empty;

    /// <summary>
    /// Gets a value indicating whether the person can open the folder and can be taken out of it.
    /// </summary>
    public bool CanBeRemoved { get; init; }

    /// <summary>
    /// Gets the time the person joined or was invited.
    /// </summary>
    public DateTime Since { get; init; }
}
