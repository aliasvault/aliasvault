//-----------------------------------------------------------------------
// <copyright file="UnlockMethodHelper.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Helpers;

using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text.Json;
using AliasServerDb;
using AliasVault.Api.Services;
using AliasVault.Shared.Models.Enums;
using AliasVault.Shared.Models.WebApi.V2.Security;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// The unlock methods of an account as clients cache them for an offline unlock.
/// </summary>
public static class UnlockMethodHelper
{
    /// <summary>
    /// Get the GET /v2/UnlockMethod response for the user.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="user">The user.</param>
    /// <param name="webAuthn">WebAuthnService instance.</param>
    /// <returns>The user's unlock methods with their revision.</returns>
    public static async Task<UnlockMethodsResponse> GetResponseAsync(AliasServerDbContext context, AliasVaultUser user, WebAuthnService webAuthn)
    {
        var methods = await GetUnlockMethodsAsync(context, user);
        return new UnlockMethodsResponse { Revision = ComputeRevision(methods), PasskeysAvailable = webAuthn.IsAvailable, Methods = methods };
    }

    /// <summary>
    /// Get every unlock method of the user: the master password first, then the others by enrollment date.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="user">The user.</param>
    /// <returns>The unlock methods.</returns>
    public static async Task<List<UnlockMethodModel>> GetUnlockMethodsAsync(AliasServerDbContext context, AliasVaultUser user)
    {
        var rows = await context.UserUnlockMethods.Where(x => x.UserId == user.Id).ToListAsync();
        if (rows.Count > 0)
        {
            return rows.OrderBy(x => x.Type != UnlockMethodType.Password).ThenBy(x => x.CreatedAt).Select(x => new UnlockMethodModel
            {
                Id = x.Id,
                Type = UnlockMethodTypes.ToToken(x.Type),
                EncryptedName = x.EncryptedName,
                EncryptedAccountKey = x.EncryptedAccountKey,
                EncryptedAccountKeyAlgorithm = VaultKeyAlgorithms.ToToken(x.Algorithm),
                AccountKeyVersion = x.AccountKeyVersion,
                UnlockKeyDerivationParams = x.Type == UnlockMethodType.Password ? ToDerivationParams(VaultKeyMetadata.Parse(x.Metadata).RequireSrpCredentials()) : null,
                CredentialId = x.Type == UnlockMethodType.Passkey ? Base64Url.EncodeToString(x.ExternalId) : null,
                RelyingPartyId = x.Type == UnlockMethodType.Passkey ? VaultKeyMetadata.Parse(x.Metadata).RelyingPartyId : null,
                CreatedAt = x.CreatedAt,
            }).ToList();
        }
        else
        {
            // LEGACY: a sqlite-blob account has no Account Key and no unlock method rows; its password's derivation parameters are on the
            // personal manifest. TODO: remove this else branch once every account has upgraded to manifest-v1.
            var legacyCredentials = await AuthHelper.GetUserLatestVaultEncryptionSettingsAsync(context, user);
            return [new UnlockMethodModel { Type = UnlockMethodTypes.ToToken(UnlockMethodType.Password), UnlockKeyDerivationParams = ToDerivationParams(legacyCredentials) }];
        }
    }

    /// <summary>
    /// Get the revision of a list of unlock methods: a hash of its content, so it changes whenever a cached copy is outdated.
    /// </summary>
    /// <param name="methods">The unlock methods.</param>
    /// <returns>The revision (base64url).</returns>
    public static string ComputeRevision(List<UnlockMethodModel> methods) => Base64Url.EncodeToString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(methods)));

    /// <summary>
    /// Get the parameters the master password's unlock key is derived with.
    /// </summary>
    /// <param name="credentials">The password's SRP credentials.</param>
    /// <returns>The derivation parameters.</returns>
    private static UnlockKeyDerivationParamsModel ToDerivationParams(UserSrpCredentials credentials) => new() { Salt = credentials.Salt, EncryptionType = credentials.EncryptionType, EncryptionSettings = credentials.EncryptionSettings };
}
