//-----------------------------------------------------------------------
// <copyright file="KeyChainHelper.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Helpers;

using AliasServerDb;
using AliasVault.Shared.Models.Enums;
using AliasVault.Shared.Models.WebApi.V2.Auth;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// The account-wide key chain: the personal VEK and the account and signing keypairs, encrypted with the Account Key.
/// </summary>
public static class KeyChainHelper
{
    /// <summary>
    /// Get the user's key chain.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="user">The user.</param>
    /// <returns>The key chain; every field is null for a legacy account without one.</returns>
    public static async Task<KeyChainResponse> GetKeyChainAsync(AliasServerDbContext context, AliasVaultUser user)
    {
        var personalManifestId = await GroupHelper.GetPersonalManifestIdAsync(context, user.PersonalGroupId);
        var accessKey = personalManifestId is null ? null : await context.VaultManifestAccessKeys.Where(x => x.UserId == user.Id && x.Type == ManifestKeyType.AccountKey && x.VaultManifestId == personalManifestId.Value).OrderByDescending(x => x.KeyVersion).Select(x => new { x.EncryptedVek, x.KeyVersion }).FirstOrDefaultAsync();
        var accountKeypair = await context.UserGrantKeys.Where(x => x.UserId == user.Id && x.IsPrimary).Select(x => new { x.PublicKey, x.EncryptedPrivateKey }).FirstOrDefaultAsync();
        var signingKeypair = await context.UserSigningKeys.Where(x => x.UserId == user.Id && x.IsPrimary).Select(x => new { x.PublicKey, x.EncryptedPrivateKey }).FirstOrDefaultAsync();

        return new KeyChainResponse
        {
            EncryptedVek = accessKey?.EncryptedVek,
            KeyVersion = accessKey?.KeyVersion ?? 0,
            AccountPublicKey = accountKeypair?.PublicKey,
            EncryptedAccountPrivateKey = accountKeypair?.EncryptedPrivateKey,
            SigningPublicKey = signingKeypair?.PublicKey,
            EncryptedSigningPrivateKey = signingKeypair?.EncryptedPrivateKey,
        };
    }
}
