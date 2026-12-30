//-----------------------------------------------------------------------
// <copyright file="EmailClaimTransfer.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Vault;

using System.ComponentModel.DataAnnotations;

/// <summary>
/// The move of one email alias to another manifest (see <see cref="EmailClaimTransferRequest"/>).
/// </summary>
public class EmailClaimTransfer
{
    /// <summary>Gets or sets the full email address of the alias.</summary>
    [StringLength(255)]
    public required string Address { get; set; }

    /// <summary>Gets or sets the manifest that owns the alias before the move.</summary>
    public required Guid SourceManifestId { get; set; }

    /// <summary>Gets or sets the claim version the client was served, which the signature covers.</summary>
    public required long ClaimVersion { get; set; }

    /// <summary>Gets or sets the caller's Ed25519 signature over the transfer (see <c>Signing.EmailClaimTransferMessage</c>).</summary>
    [StringLength(255)]
    public required string Signature { get; set; }
}
