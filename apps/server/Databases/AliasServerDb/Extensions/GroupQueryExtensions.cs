//-----------------------------------------------------------------------
// <copyright file="GroupQueryExtensions.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb.Extensions;

using AliasServerDb.Models;

/// <summary>
/// Queries that resolve what belongs to a user. Everything in a shared manifest counts towards the owner of its group, never
/// towards the other members.
/// </summary>
public static class GroupQueryExtensions
{
    /// <summary>
    /// The groups a user owns: their personal group, and one for each folder they share.
    /// </summary>
    /// <param name="context">The database context.</param>
    /// <param name="userId">The user.</param>
    /// <param name="type">Only groups of this type, or null for all.</param>
    /// <returns>The group ids.</returns>
    public static IQueryable<Guid> OwnedGroupIds(this AliasServerDbContext context, string userId, GroupType? type = null)
    {
        return context.GroupMembers.Where(m => m.UserId == userId && m.Role == GroupRole.Owner && (type == null || m.Group.Type == type)).Select(m => m.GroupId);
    }
}
