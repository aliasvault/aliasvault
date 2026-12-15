//-----------------------------------------------------------------------
// <copyright file="UnlockKeyDerivationParamsModel.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Security;

/// <summary>
/// The parameters the master password's unlock key is derived with.
/// </summary>
public class UnlockKeyDerivationParamsModel
{
    /// <summary>Gets or sets the salt.</summary>
    public required string Salt { get; set; }

    /// <summary>Gets or sets the key derivation algorithm, e.g. "Argon2Id".</summary>
    public required string EncryptionType { get; set; }

    /// <summary>Gets or sets the key derivation settings as JSON.</summary>
    public required string EncryptionSettings { get; set; }
}
