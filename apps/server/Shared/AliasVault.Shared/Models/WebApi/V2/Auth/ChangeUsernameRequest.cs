//-----------------------------------------------------------------------
// <copyright file="ChangeUsernameRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

/// <summary>
/// A request to change the username of the current account, carrying the SRP proof of the current password.
/// </summary>
public class ChangeUsernameRequest
{
    /// <summary>
    /// Gets the requested username.
    /// </summary>
    public required string NewUsername { get; init; } = string.Empty;

    /// <summary>
    /// Gets the client public ephemeral.
    /// </summary>
    public required string ClientPublicEphemeral { get; init; } = string.Empty;

    /// <summary>
    /// Gets the client session proof.
    /// </summary>
    public required string ClientSessionProof { get; init; } = string.Empty;
}
