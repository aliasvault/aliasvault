//-----------------------------------------------------------------------
// <copyright file="FakeSmsProviderFactory.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.IntegrationTests.Sms.Helpers;

using AliasVault.Sms;
using AliasVault.Sms.Providers;

/// <summary>
/// Hands out the test's fake provider whenever the stored connection names it.
/// </summary>
/// <param name="provider">The fake provider.</param>
public sealed class FakeSmsProviderFactory(FakeSmsProvider provider) : ISmsProviderFactory
{
    /// <inheritdoc />
    public ISmsProvider? Create(SmsConfig config) =>
        config.IsEnabled && config.Provider == FakeSmsProvider.ProviderName ? provider : null;
}
