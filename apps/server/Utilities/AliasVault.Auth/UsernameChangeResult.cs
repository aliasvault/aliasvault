//-----------------------------------------------------------------------
// <copyright file="UsernameChangeResult.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Auth;

using AliasVault.Shared.Models.Enums;

/// <summary>
/// The outcome of a username change.
/// </summary>
/// <param name="Error">The reason the change was refused, or null when it succeeded.</param>
/// <param name="OldUsername">The username before the change.</param>
/// <param name="NewUsername">The username after the change.</param>
/// <param name="RevokedSessions">The number of sessions (refresh tokens) that were revoked.</param>
public sealed record UsernameChangeResult(ApiErrorCode? Error, string OldUsername, string NewUsername, int RevokedSessions)
{
    /// <summary>
    /// A refused change.
    /// </summary>
    /// <param name="error">The reason.</param>
    /// <returns>The result.</returns>
    public static UsernameChangeResult Failed(ApiErrorCode error) => new(error, string.Empty, string.Empty, 0);
}
