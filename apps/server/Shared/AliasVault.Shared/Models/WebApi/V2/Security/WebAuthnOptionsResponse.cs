//-----------------------------------------------------------------------
// <copyright file="WebAuthnOptionsResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Security;

using System.Text.Json;

/// <summary>
/// The WebAuthn options a client passes to the browser to create a credential.
/// </summary>
public class WebAuthnOptionsResponse
{
    /// <summary>Gets or sets the PublicKeyCredentialCreationOptions in their WebAuthn JSON form.</summary>
    public JsonElement Options { get; set; }
}
