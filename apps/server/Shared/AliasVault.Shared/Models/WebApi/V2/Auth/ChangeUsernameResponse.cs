//-----------------------------------------------------------------------
// <copyright file="ChangeUsernameResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

/// <summary>
/// The result of a username change.
/// </summary>
public class ChangeUsernameResponse
{
    /// <summary>
    /// Gets the account's new username, as stored by the server; the client keeps this one.
    /// </summary>
    public required string Username { get; init; }
}
