//-----------------------------------------------------------------------
// <copyright file="WebAuthnRegistration.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Models;

/// <summary>
/// A verified new credential.
/// </summary>
/// <param name="CredentialId">The credential id.</param>
/// <param name="PublicKey">The credential public key (COSE).</param>
/// <param name="SignCount">The signature counter at registration.</param>
/// <param name="Aaguid">The AAGUID the authenticator reported, which names its passkey provider.</param>
public sealed record WebAuthnRegistration(byte[] CredentialId, byte[] PublicKey, uint SignCount, Guid Aaguid);
