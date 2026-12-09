//-----------------------------------------------------------------------
// <copyright file="SmsConnection.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

using AliasVault.Sms.Providers;

/// <summary>
/// A complete SMS provider connection: the stored configuration and the provider created from it.
/// </summary>
/// <param name="Config">The connection configuration.</param>
/// <param name="Provider">The provider.</param>
public sealed record SmsConnection(SmsConfig Config, ISmsProvider Provider);
