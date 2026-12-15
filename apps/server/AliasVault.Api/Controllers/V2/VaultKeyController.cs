//-----------------------------------------------------------------------
// <copyright file="VaultKeyController.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Controllers.V2;

using AliasServerDb;
using AliasVault.Api.Controllers.Abstracts;
using AliasVault.Api.Helpers;
using AliasVault.Shared.Models.Enums;
using AliasVault.Shared.Models.WebApi.V2.Auth;
using Asp.Versioning;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// LEGACY: the key chain bundled with the master password's encrypted Account Key and derivation parameters, which
/// clients before 0.33.0 read. Clients 0.33.0+ read the new GET /v2/KeyChain and GET /v2/UnlockMethod endpoints instead.
/// </summary>
/// <param name="dbContextFactory">DbContext factory.</param>
/// <param name="userManager">UserManager.</param>
[ApiVersion("2")]
public class VaultKeyController(IAliasServerDbContextFactory dbContextFactory, UserManager<AliasVaultUser> userManager) : AuthenticatedRequestController(userManager)
{
    /// <summary>
    /// Get the key chain with the encrypted Account Key and KEK derivation parameters of the master password.
    /// </summary>
    /// <param name="type">The unlock method type; only "password" is served.</param>
    /// <returns>The vault key envelope DTO.</returns>
    /// <remarks>Deprecated since 0.33.0. TODO: remove this controller once AppInfo.MinimumClientVersion only allows clients from 0.33.0 on.</remarks>
    [HttpGet("{type}")]
    public async Task<IActionResult> Get(string type)
    {
        await using var context = await dbContextFactory.CreateDbContextAsync();
        var user = await GetCurrentUserAsync();
        if (user == null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        // An unknown unlock method token is a malformed request; a null key is reserved for "no key stored for this method".
        if (!UnlockMethodTypes.TryParse(type?.ToLowerInvariant(), out var parsedType) || parsedType != UnlockMethodType.Password)
        {
            return ApiError.Result(ApiErrorCode.INVALID_REQUEST, 400);
        }

        var unlockMethod = await context.UserUnlockMethods.FirstOrDefaultAsync(x => x.UserId == user.Id && x.Type == parsedType);
        if (unlockMethod == null)
        {
            return Ok(new VaultKeyGetResponse { VaultKey = null });
        }

        var keyChain = await KeyChainHelper.GetKeyChainAsync(context, user);
        var credentials = VaultKeyMetadata.Parse(unlockMethod.Metadata).RequireSrpCredentials();
        return Ok(new VaultKeyGetResponse
        {
            VaultKey = new VaultKeyResponse
            {
                Type = UnlockMethodTypes.ToToken(unlockMethod.Type),
                EncryptedAccountKey = unlockMethod.EncryptedAccountKey,
                Algorithm = VaultKeyAlgorithms.ToToken(unlockMethod.Algorithm),
                EncryptedVek = keyChain.EncryptedVek,
                KeyVersion = keyChain.KeyVersion,
                AccountPublicKey = keyChain.AccountPublicKey,
                EncryptedAccountPrivateKey = keyChain.EncryptedAccountPrivateKey,
                SigningPublicKey = keyChain.SigningPublicKey,
                EncryptedSigningPrivateKey = keyChain.EncryptedSigningPrivateKey,
                Salt = credentials.Salt,
                EncryptionType = credentials.EncryptionType,
                EncryptionSettings = credentials.EncryptionSettings,
            },
        });
    }
}
