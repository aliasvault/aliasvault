//-----------------------------------------------------------------------
// <copyright file="ChangeUsernameValidateRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

/// <summary>
/// A request to check whether the current account can change into the specified username, before the username change is confirmed.
/// </summary>
public class ChangeUsernameValidateRequest
{
    /// <summary>
    /// Gets the requested username.
    /// </summary>
    public required string NewUsername { get; init; } = string.Empty;
}
