//-----------------------------------------------------------------------
// <copyright file="PasskeyUnlockEnrollRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Security;

using System.Text.Json;

/// <summary>
/// Request for POST /v2/UnlockMethod/passkey.
/// </summary>
public class PasskeyUnlockEnrollRequest
{
    /// <summary>Gets or sets the passkey's name, encrypted with the Account Key on the client.</summary>
    public string EncryptedName { get; set; } = string.Empty;

    /// <summary>Gets or sets the created credential (attestation response) in its WebAuthn JSON form, without extension results.</summary>
    public JsonElement Credential { get; set; }

    /// <summary>Gets or sets the Account Key encrypted with the passkey KEK.</summary>
    public string EncryptedAccountKey { get; set; } = string.Empty;

    /// <summary>Gets or sets the algorithm <see cref="EncryptedAccountKey"/> is encrypted with.</summary>
    public string EncryptedAccountKeyAlgorithm { get; set; } = string.Empty;
}
