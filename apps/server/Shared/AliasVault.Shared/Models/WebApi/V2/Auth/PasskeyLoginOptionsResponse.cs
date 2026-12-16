//-----------------------------------------------------------------------
// <copyright file="PasskeyLoginOptionsResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

using System.Text.Json;

/// <summary>
/// Response for POST /v2/Auth/passkey-login/options.
/// </summary>
public class PasskeyLoginOptionsResponse
{
    /// <summary>Gets or sets the PublicKeyCredentialRequestOptions in their WebAuthn JSON form.</summary>
    public JsonElement Options { get; set; }

    /// <summary>Gets or sets the id of this login attempt, to send back with the assertion.</summary>
    public string LoginSessionId { get; set; } = string.Empty;
}
