//-----------------------------------------------------------------------
// <copyright file="FakeSmsSecrets.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.Sms.Helpers;

using AliasVault.Sms;

/// <summary>
/// SMS secrets held in memory, standing in for the secrets directory.
/// </summary>
public sealed class FakeSmsSecrets : ISmsSecrets
{
    /// <summary>
    /// Gets or sets the Twilio auth token; null means not configured.
    /// </summary>
    public string? TwilioAuthToken { get; set; }

    /// <inheritdoc />
    public string TwilioAuthTokenLocation => "/secrets/twilio_auth_token";

    /// <inheritdoc />
    public string? GetTwilioAuthToken() => TwilioAuthToken;
}
