//-----------------------------------------------------------------------
// <copyright file="PublicStatusResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Status;

/// <summary>
/// Response for GET /v2/Status/public: the server settings a logged out client needs for its login page.
/// </summary>
public class PublicStatusResponse
{
    /// <summary>
    /// Gets or sets a value indicating whether this server is set up for passkey login.
    /// </summary>
    public bool PasskeysAvailable { get; set; }

    /// <summary>
    /// Gets or sets a value indicating whether anyone can register; when false, only with an invite.
    /// </summary>
    public bool PublicRegistrationEnabled { get; set; }
}
