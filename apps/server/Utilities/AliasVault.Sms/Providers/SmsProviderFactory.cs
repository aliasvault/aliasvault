//-----------------------------------------------------------------------
// <copyright file="SmsProviderFactory.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

using AliasVault.Sms.Providers.Twilio;

/// <summary>
/// Creates the configured SMS provider. The connection is stored in the server settings and can change at any time,
/// so a provider is created for each use; they are lightweight and share one HTTP client.
/// </summary>
/// <param name="httpClient">The HTTP client for the provider's API.</param>
public sealed class SmsProviderFactory(HttpClient httpClient) : ISmsProviderFactory
{
    /// <inheritdoc />
    public ISmsProvider? Create(SmsConfig config)
    {
        if (!config.IsEnabled)
        {
            return null;
        }

        return config.Provider switch
        {
            TwilioSmsProvider.ProviderName when !string.IsNullOrWhiteSpace(config.TwilioAccountSid) && !string.IsNullOrWhiteSpace(config.TwilioAuthToken)
                => new TwilioSmsProvider(httpClient, config.TwilioAccountSid, config.TwilioAuthToken),
            _ => null,
        };
    }
}
