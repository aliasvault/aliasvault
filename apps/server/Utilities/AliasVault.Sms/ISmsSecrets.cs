//-----------------------------------------------------------------------
// <copyright file="ISmsSecrets.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

/// <summary>
/// Supplies the SMS provider credentials that are kept out of the database, like the other platform secrets.
/// </summary>
public interface ISmsSecrets
{
    /// <summary>
    /// Gets a description of where the Twilio auth token is read from, shown to the admin.
    /// </summary>
    string TwilioAuthTokenLocation { get; }

    /// <summary>
    /// Get the Twilio auth token.
    /// </summary>
    /// <returns>The token, or null when it is not configured.</returns>
    string? GetTwilioAuthToken();
}
