//-----------------------------------------------------------------------
// <copyright file="PublicStatusResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Status;

/// <summary>
/// Response for GET /v2/Status/public: the server settings that apply to every client, also when logged out.
/// </summary>
public class PublicStatusResponse
{
    /// <summary>
    /// Gets or sets a value indicating whether anyone can register; when false, only with an invite.
    /// </summary>
    public bool PublicRegistrationEnabled { get; set; }

    /// <summary>
    /// Gets or sets the maximum size of a request body in megabytes.
    /// </summary>
    public int MaxUploadSizeMb { get; set; }
}
