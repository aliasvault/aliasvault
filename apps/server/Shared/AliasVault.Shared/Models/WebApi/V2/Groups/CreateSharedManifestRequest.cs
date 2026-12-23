//-----------------------------------------------------------------------
// <copyright file="CreateSharedManifestRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Groups;

using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using AliasVault.Shared.Models.WebApi.V2.Vault;

/// <summary>
/// Request for POST /v2/Groups/manifests: create a shared manifest with its first content, in a group of its own.
/// </summary>
public class CreateSharedManifestRequest : IFrameBody
{
    /// <summary>Gets or sets the new manifest under its client-generated id, with its first content and its mail delivery key.</summary>
    public required ManifestWrite Manifest { get; set; }

    /// <summary>Gets or sets the manifest VEK encrypted with the user's own public key (base64), decryptable only by the user.</summary>
    [StringLength(2000)]
    public required string SelfEncryptedVek { get; set; }

    /// <summary>
    /// Gets or sets the user's own account public key (JWK) the <see cref="SelfEncryptedVek"/> was encrypted with.
    /// </summary>
    [StringLength(4000)]
    public required string SelfAccountPublicKey { get; set; }

    /// <summary>Gets or sets the asymmetric algorithm the caller's own grant was encrypted with.</summary>
    [StringLength(30)]
    public required string Algorithm { get; set; }

    /// <summary>Gets or sets the caller's signature over their own grant.</summary>
    [StringLength(255)]
    public required string SelfGrantSignature { get; set; }

    /// <summary>Gets or sets the name of the manifest, encrypted with the manifest's own key (base64).</summary>
    [StringLength(2000)]
    public string? EncryptedName { get; set; }

    /// <inheritdoc/>
    [JsonIgnore]
    public IEnumerable<IFramePart> FrameParts => Manifest is null ? [] : [Manifest];
}
