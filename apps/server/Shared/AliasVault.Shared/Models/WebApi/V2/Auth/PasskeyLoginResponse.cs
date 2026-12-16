//-----------------------------------------------------------------------
// <copyright file="PasskeyLoginResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

/// <summary>
/// Response for POST /v2/Auth/passkey-login: the account the passkey belongs to and the session tokens.
/// </summary>
public class PasskeyLoginResponse
{
    /// <summary>Gets or sets the username of the account the passkey belongs to.</summary>
    public string Username { get; set; } = string.Empty;

    /// <summary>Gets or sets the JWT and refresh token.</summary>
    public required TokenModel Token { get; set; }
}
