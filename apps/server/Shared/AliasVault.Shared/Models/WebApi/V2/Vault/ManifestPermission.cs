//-----------------------------------------------------------------------
// <copyright file="ManifestPermission.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Vault;

using System.Text.Json.Serialization;

/// <summary>
/// What a user may do with a shared manifest, beyond reading and changing its contents.
/// </summary>
[JsonConverter(typeof(KebabCaseEnumConverter))]
public enum ManifestPermission
{
    /// <summary>Grant and revoke access to the manifest and publish its email delivery key.</summary>
    Administer = 0,

    /// <summary>Include the manifest in a vault export. Client-side functional gate only: whoever holds the manifest's key can technically read all of it.</summary>
    Export = 1,
}
