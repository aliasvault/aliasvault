//-----------------------------------------------------------------------
// <copyright file="FakeLoginProfile.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Models;

using AliasServerDb;
using AliasServerDb.Models;

/// <summary>
/// The user and SRP credentials a non-existent username answers with, the same on every request.
/// </summary>
/// <param name="User">The user, which is never stored.</param>
/// <param name="Credentials">The SRP credentials, which no password matches.</param>
public sealed record FakeLoginProfile(AliasVaultUser User, UserSrpCredentials Credentials);
