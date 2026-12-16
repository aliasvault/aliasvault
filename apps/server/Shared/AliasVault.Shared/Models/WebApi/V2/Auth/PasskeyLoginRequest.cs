//-----------------------------------------------------------------------
// <copyright file="PasskeyLoginRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

using System.Text.Json;

/// <summary>
/// Request for POST /v2/Auth/passkey-login.
/// </summary>
public class PasskeyLoginRequest
{
    /// <summary>Gets or sets the id of the login attempt the options were issued for.</summary>
    public string LoginSessionId { get; set; } = string.Empty;

    /// <summary>Gets or sets the passkey assertion in its WebAuthn JSON form, without extension results.</summary>
    public JsonElement Credential { get; set; }

    /// <summary>Gets or sets a value indicating whether the user wants to be remembered, which extends the refresh token lifetime.</summary>
    public bool RememberMe { get; set; }
}
