//-----------------------------------------------------------------------
// <copyright file="ValidateLoginResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Auth;

using System.Text.Json.Serialization;

/// <summary>
/// Server answer to a finished SRP handshake: the server proof plus the tokens and the master password's encrypted Account
/// Key, unless two-factor is still pending.
/// </summary>
public class ValidateLoginResponse
{
    /// <summary>
    /// Initializes a new instance of the <see cref="ValidateLoginResponse"/> class.
    /// </summary>
    /// <param name="requiresTwoFactor">Whether two factor authentication is required to login the user.</param>
    /// <param name="serverSessionProof">Client session proof.</param>
    /// <param name="token">Token model.</param>
    /// <param name="encryptedAccountKey">The Account Key encrypted for the master password unlock method.</param>
    public ValidateLoginResponse(bool requiresTwoFactor, string serverSessionProof, TokenModel? token, string? encryptedAccountKey = null)
    {
        RequiresTwoFactor = requiresTwoFactor;
        ServerSessionProof = serverSessionProof;
        Token = token;
        EncryptedAccountKey = encryptedAccountKey;
    }

    /// <summary>
    /// Gets or sets a value indicating whether two factor authentication is required to finish login.
    /// </summary>
    [JsonPropertyName("requiresTwoFactor")]
    public bool RequiresTwoFactor { get; set; }

    /// <summary>
    /// Gets or sets the server's session proof.
    /// </summary>
    [JsonPropertyName("serverSessionProof")]
    public string ServerSessionProof { get; set; }

    /// <summary>
    /// Gets or sets the JWT and refresh token.
    /// </summary>
    [JsonPropertyName("token")]
    public TokenModel? Token { get; set; }

    /// <summary>
    /// Gets or sets the Account Key encrypted for the master password unlock method the login proved; null until the tokens
    /// are issued, and for a legacy account without a key chain.
    /// </summary>
    [JsonPropertyName("encryptedAccountKey")]
    public string? EncryptedAccountKey { get; set; }
}
