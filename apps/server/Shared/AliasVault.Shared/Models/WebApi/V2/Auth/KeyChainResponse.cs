//-----------------------------------------------------------------------
// <copyright file="KeyChainResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

/// <summary>
/// Response for GET /v2/KeyChain: the account-wide keys encrypted with the Account Key. The Account Key encrypted for
/// each unlock method comes from GET /v2/UnlockMethod.
/// </summary>
public class KeyChainResponse
{
    /// <summary>Gets or sets the newest personal VEK encrypted with the Account Key.</summary>
    public string? EncryptedVek { get; set; }

    /// <summary>Gets or sets the generation of the personal VEK that <see cref="EncryptedVek"/> yields.</summary>
    public int KeyVersion { get; set; }

    /// <summary>Gets or sets the account public key.</summary>
    public string? AccountPublicKey { get; set; }

    /// <summary>Gets or sets the account private key encrypted with the Account Key.</summary>
    public string? EncryptedAccountPrivateKey { get; set; }

    /// <summary>Gets or sets the account signing public key.</summary>
    public string? SigningPublicKey { get; set; }

    /// <summary>Gets or sets the account signing private key encrypted with the Account Key.</summary>
    public string? EncryptedSigningPrivateKey { get; set; }
}
