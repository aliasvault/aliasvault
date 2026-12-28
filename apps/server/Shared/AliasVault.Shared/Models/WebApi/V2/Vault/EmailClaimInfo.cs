//-----------------------------------------------------------------------
// <copyright file="EmailClaimInfo.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Vault;

/// <summary>
/// The manifest that owns an email alias.
/// </summary>
public class EmailClaimInfo
{
    /// <summary>Gets or sets the full email address of the alias.</summary>
    public required string Address { get; set; }

    /// <summary>Gets or sets the manifest that owns the alias.</summary>
    public required Guid OwnerManifestId { get; set; }

    /// <summary>Gets or sets the claim version, which a transfer to another manifest is signed over.</summary>
    public required long ClaimVersion { get; set; }
}
