//-----------------------------------------------------------------------
// <copyright file="DeleteManifestRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Groups;

/// <summary>
/// Delete a shared manifest (POST /v2/Groups/{groupId}/manifests/{manifestId}/delete/confirm).
/// </summary>
public class DeleteManifestRequest : PasswordConfirmationRequest
{
    /// <summary>Gets or sets a value indicating whether the owner moved the contents to their personal vault first, which turns sharing off.</summary>
    public bool ContentsMoved { get; set; }
}
