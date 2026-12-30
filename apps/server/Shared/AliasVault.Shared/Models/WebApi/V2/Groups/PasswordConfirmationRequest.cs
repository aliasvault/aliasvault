//-----------------------------------------------------------------------
// <copyright file="PasswordConfirmationRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Groups;

using System.ComponentModel.DataAnnotations;

/// <summary>
/// The SRP proof of the caller's master password, for the sharing actions that are confirmed with it.
/// </summary>
public class PasswordConfirmationRequest
{
    /// <summary>Gets or sets the client's public ephemeral of the SRP handshake started by the initiate endpoint.</summary>
    [StringLength(1000)]
    public required string ClientPublicEphemeral { get; set; }

    /// <summary>Gets or sets the client's SRP session proof.</summary>
    [StringLength(255)]
    public required string ClientSessionProof { get; set; }
}
