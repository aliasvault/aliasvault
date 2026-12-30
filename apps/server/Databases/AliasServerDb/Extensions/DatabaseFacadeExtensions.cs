//-----------------------------------------------------------------------
// <copyright file="DatabaseFacadeExtensions.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb.Extensions;

using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;

/// <summary>
/// Extension methods for <see cref="DatabaseFacade"/>.
/// </summary>
public static class DatabaseFacadeExtensions
{
    /// <summary>
    /// Take a PostgreSQL advisory lock on <paramref name="key"/> that holds until the open transaction ends. Another caller
    /// with the same key waits until then. Without an open transaction the lock is released right away.
    /// </summary>
    /// <param name="database">The database, inside an open transaction.</param>
    /// <param name="key">The lock key, prefixed with what it protects.</param>
    /// <returns>A task that completes once the lock is held.</returns>
    public static async Task AdvisoryLockAsync(this DatabaseFacade database, string key)
    {
        await database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))");
    }

    /// <summary>
    /// Take the lock that vault writes and alias transfers of a manifest share.
    /// </summary>
    /// <param name="database">The database, inside an open transaction.</param>
    /// <param name="manifestId">The manifest.</param>
    /// <returns>A task that completes once the lock is held.</returns>
    public static Task LockManifestRevisionsAsync(this DatabaseFacade database, Guid manifestId) => database.AdvisoryLockAsync($"manifest-revisions:{manifestId}");
}
