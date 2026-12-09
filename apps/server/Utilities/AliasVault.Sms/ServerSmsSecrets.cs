//-----------------------------------------------------------------------
// <copyright file="ServerSmsSecrets.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

using AliasVault.Shared.Server.Utilities;

/// <summary>
/// Reads the SMS provider credentials the same way as the other platform secrets: from the secrets directory when
/// running in a container, otherwise from environment variables.
/// </summary>
public sealed class ServerSmsSecrets : ISmsSecrets
{
    /// <inheritdoc />
    public string TwilioAuthTokenLocation => SecretReader.GetTwilioAuthTokenLocation();

    /// <inheritdoc />
    public string? GetTwilioAuthToken()
    {
        var token = SecretReader.GetTwilioAuthToken();
        return string.IsNullOrEmpty(token) ? null : token;
    }
}
