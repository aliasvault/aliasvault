//-----------------------------------------------------------------------
// <copyright file="UnshareManifestRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Groups;

using System.ComponentModel.DataAnnotations;

/// <summary>
/// Turn a shared manifest back into a personal one (POST /v2/Groups/{groupId}/manifests/{manifestId}/unshare).
/// </summary>
public class UnshareManifestRequest
{
    /// <summary>
    /// Gets or sets the owner's Ed25519 signature over the unshare (see <c>Signing.UnshareManifestMessage</c>).
    /// </summary>
    [StringLength(255)]
    public required string Signature { get; set; }
}
