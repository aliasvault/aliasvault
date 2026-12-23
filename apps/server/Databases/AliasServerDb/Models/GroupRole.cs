//-----------------------------------------------------------------------
// <copyright file="GroupRole.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb.Models;

/// <summary>
/// Group roles.
/// </summary>
public enum GroupRole
{
    /// <summary>
    /// Can do everything a member can, plus inviting and removing people and renaming and deleting the group's shared manifests.
    /// </summary>
    Owner = 0,

    /// <summary>
    /// Can read and change everything in the shared manifests they hold a grant on.
    /// </summary>
    Member = 1,
}
