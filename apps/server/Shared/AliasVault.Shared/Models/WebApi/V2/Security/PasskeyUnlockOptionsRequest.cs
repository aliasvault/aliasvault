//-----------------------------------------------------------------------
// <copyright file="PasskeyUnlockOptionsRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Security;

/// <summary>
/// Request for POST /v2/UnlockMethod/passkey/options: the master password proof for the challenge of GET /v2/UnlockMethod/passkey/initiate.
/// </summary>
public class PasskeyUnlockOptionsRequest
{
    /// <summary>Gets or sets the client's SRP public ephemeral.</summary>
    public string ClientPublicEphemeral { get; set; } = string.Empty;

    /// <summary>Gets or sets the client's SRP session proof.</summary>
    public string ClientSessionProof { get; set; } = string.Empty;
}
