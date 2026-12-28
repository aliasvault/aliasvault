//-----------------------------------------------------------------------
// <copyright file="EmailClaimTransferRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Vault;

using System.ComponentModel.DataAnnotations;

/// <summary>
/// Moves email aliases to another manifest, each move signed by the caller.
/// </summary>
public class EmailClaimTransferRequest
{
    /// <summary>Gets or sets the manifest that becomes the new owner of the aliases.</summary>
    public required Guid TargetManifestId { get; set; }

    /// <summary>Gets or sets the aliases to move.</summary>
    [MaxLength(VaultWriteLimits.MaxClaimedAddressesPerPush)]
    public required List<EmailClaimTransfer> Claims { get; set; }

    /// <summary>Gets or sets a value indicating whether to only check that the move is allowed. Ignored inside a vault write.</summary>
    public bool CheckOnly { get; set; }
}
