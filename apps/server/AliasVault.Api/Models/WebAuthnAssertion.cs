//-----------------------------------------------------------------------
// <copyright file="WebAuthnAssertion.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Models;

using AliasServerDb;

/// <summary>
/// A verified assertion.
/// </summary>
/// <param name="UnlockMethod">The passkey unlock method whose credential signed it.</param>
/// <param name="SignCount">The signature counter the authenticator reported.</param>
public sealed record WebAuthnAssertion(UserUnlockMethod UnlockMethod, uint SignCount);
