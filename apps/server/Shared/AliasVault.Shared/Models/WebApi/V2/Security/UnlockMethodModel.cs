//-----------------------------------------------------------------------
// <copyright file="UnlockMethodModel.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Security;

/// <summary>
/// One unlock method of the account, with the Account Key encrypted for it and what a client needs to unlock with it.
/// </summary>
public class UnlockMethodModel
{
    /// <summary>Gets or sets the unlock method id; null for the master password of a legacy account without an Account Key.</summary>
    public Guid? Id { get; set; }

    /// <summary>Gets or sets the unlock method type token, e.g. "password" or "passkey".</summary>
    public required string Type { get; set; }

    /// <summary>Gets or sets the name the user gave this unlock method, encrypted with the Account Key. Passkey only.</summary>
    public string? EncryptedName { get; set; }

    /// <summary>Gets or sets the Account Key encrypted with this method's KEK; null for the master password of a legacy account.</summary>
    public string? EncryptedAccountKey { get; set; }

    /// <summary>Gets or sets the algorithm <see cref="EncryptedAccountKey"/> is encrypted with.</summary>
    public string? EncryptedAccountKeyAlgorithm { get; set; }

    /// <summary>Gets or sets the version of the Account Key that <see cref="EncryptedAccountKey"/> contains.</summary>
    public int AccountKeyVersion { get; set; }

    /// <summary>Gets or sets the parameters the unlock key is derived with. Master password only.</summary>
    public UnlockKeyDerivationParamsModel? UnlockKeyDerivationParams { get; set; }

    /// <summary>Gets or sets the WebAuthn credential id (base64url). Passkey only.</summary>
    public string? CredentialId { get; set; }

    /// <summary>Gets or sets the WebAuthn relying party id the passkey is bound to. Passkey only.</summary>
    public string? RelyingPartyId { get; set; }

    /// <summary>Gets or sets when the method was added.</summary>
    public DateTime CreatedAt { get; set; }
}
