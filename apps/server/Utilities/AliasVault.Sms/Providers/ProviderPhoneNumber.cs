//-----------------------------------------------------------------------
// <copyright file="ProviderPhoneNumber.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// A phone number provisioned on the provider account.
/// </summary>
/// <param name="ProviderNumberId">The provider's identifier for the number.</param>
/// <param name="Number">The number in E.164 format.</param>
public sealed record ProviderPhoneNumber(string ProviderNumberId, string Number);
