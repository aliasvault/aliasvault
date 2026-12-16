//-----------------------------------------------------------------------
// <copyright file="UnlockMethodsResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Security;

/// <summary>
/// Response of GET /v2/UnlockMethod: every unlock method of the account. Clients cache it as-is for an offline unlock.
/// </summary>
public class UnlockMethodsResponse
{
    /// <summary>Gets or sets the revision of <see cref="Methods"/>; /v2/Status reports the same value.</summary>
    public required string Revision { get; set; }

    /// <summary>Gets or sets a value indicating whether this server is set up for passkey unlock (WebAuthn).</summary>
    public bool PasskeysAvailable { get; set; }

    /// <summary>Gets or sets the WebAuthn relying party id passkeys are bound to, or null when unavailable.</summary>
    public string? RelyingPartyId { get; set; }

    /// <summary>Gets or sets the unlock methods: the master password first, then the passkeys by enrollment date.</summary>
    public List<UnlockMethodModel> Methods { get; set; } = [];
}
