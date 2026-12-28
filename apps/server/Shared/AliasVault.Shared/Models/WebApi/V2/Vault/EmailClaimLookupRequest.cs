//-----------------------------------------------------------------------
// <copyright file="EmailClaimLookupRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Vault;

using System.ComponentModel.DataAnnotations;

/// <summary>
/// Asks which of the current user's manifests owns each of the given email aliases.
/// </summary>
public class EmailClaimLookupRequest
{
    /// <summary>Gets or sets the full email addresses of the aliases.</summary>
    [MaxLength(VaultWriteLimits.MaxClaimedAddressesPerPush)]
    public required List<string> Addresses { get; set; }
}
