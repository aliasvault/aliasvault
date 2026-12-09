//-----------------------------------------------------------------------
// <copyright file="ISmsProviderFactory.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// Creates the SMS provider for a connection configuration.
/// </summary>
public interface ISmsProviderFactory
{
    /// <summary>
    /// Create the provider named in the configuration.
    /// </summary>
    /// <param name="config">The SMS connection configuration.</param>
    /// <returns>The provider, or null when the configuration is incomplete or names an unknown provider.</returns>
    ISmsProvider? Create(SmsConfig config);
}
