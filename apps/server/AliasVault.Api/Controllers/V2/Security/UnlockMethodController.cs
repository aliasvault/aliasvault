//-----------------------------------------------------------------------
// <copyright file="UnlockMethodController.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Controllers.V2.Security;

using AliasServerDb;
using AliasVault.Api.Controllers.Abstracts;
using AliasVault.Api.Helpers;
using AliasVault.Api.Models;
using AliasVault.Api.Services;
using AliasVault.Auth;
using AliasVault.Shared;
using AliasVault.Shared.Models.Enums;
using AliasVault.Shared.Models.WebApi.V2.Auth;
using AliasVault.Shared.Models.WebApi.V2.Groups;
using AliasVault.Shared.Models.WebApi.V2.Security;
using AliasVault.Shared.Models.WebApi.V2.Vault;
using Asp.Versioning;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

/// <summary>
/// The account's unlock method management interface.
/// </summary>
/// <param name="dbContextFactory">DbContext factory.</param>
/// <param name="userManager">UserManager.</param>
/// <param name="webAuthn">WebAuthnService instance.</param>
/// <param name="timeProvider">TimeProvider instance.</param>
/// <param name="cache">IMemoryCache instance for the SRP exchanges that confirm a passkey enrollment or an unlock method removal.</param>
/// <param name="authLoggingService">AuthLoggingService.</param>
[ApiVersion("2")]
public class UnlockMethodController(IAliasServerDbContextFactory dbContextFactory, UserManager<AliasVaultUser> userManager, WebAuthnService webAuthn, TimeProvider timeProvider, IMemoryCache cache, AuthLoggingService authLoggingService) : AuthenticatedRequestController(userManager)
{
    /// <summary>
    /// The <see cref="VaultKeyMetadata.EncryptionType"/> of a passkey unlock method: KEK = HKDF of the passkey's PRF output.
    /// </summary>
    private const string PasskeyEncryptionType = "WebAuthnPrfHkdf";

    /// <summary>
    /// How many passkey unlock methods one user can have.
    /// </summary>
    private const int MaxPasskeys = 5;

    /// <summary>
    /// Get every unlock method of the user with the Account Key encrypted for it, which clients cache for an offline unlock.
    /// </summary>
    /// <returns>The unlock methods with their revision.</returns>
    [HttpGet]
    public async Task<IActionResult> Get()
    {
        var user = await GetCurrentUserAsync();
        if (user == null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        return Ok(await UnlockMethodHelper.GetResponseAsync(context, user, webAuthn));
    }

    /// <summary>
    /// Start enrolling a passkey: get the SRP challenge to prove the master password with.
    /// </summary>
    /// <returns>The SRP challenge.</returns>
    [HttpGet("passkey/initiate")]
    public async Task<IActionResult> InitiatePasskey()
    {
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        if (!webAuthn.IsAvailable)
        {
            return ApiError.Result(ApiErrorCode.CAPABILITY_NOT_AVAILABLE, 400);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        var credentials = await AuthHelper.GetUserLatestVaultEncryptionSettingsAsync(context, user);
        var serverEphemeral = AuthHelper.CreateSrpEphemeral(cache, user, SrpPurpose.PasskeyEnrollment, credentials);

        return Ok(new PasswordChangeInitiateResponse(credentials.Salt, serverEphemeral, credentials.EncryptionType, credentials.EncryptionSettings, AuthHelper.GetSrpIdentity(user)));
    }

    /// <summary>
    /// Continue enrolling a passkey: check the master password proof and get the options to create the passkey with.
    /// </summary>
    /// <param name="model">The master password proof for the challenge of <see cref="InitiatePasskey"/>.</param>
    /// <returns>The WebAuthn creation options.</returns>
    [HttpPost("passkey/options")]
    public async Task<IActionResult> PasskeyOptions([FromBody] PasskeyUnlockOptionsRequest model)
    {
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        if (!webAuthn.IsAvailable)
        {
            return ApiError.Result(ApiErrorCode.CAPABILITY_NOT_AVAILABLE, 400);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        var srpResult = await AuthHelper.ValidateStepUpAsync(cache, context, GetUserManager(), user, SrpPurpose.PasskeyEnrollment, model.ClientPublicEphemeral, model.ClientSessionProof);
        if (srpResult.Session is null)
        {
            await authLoggingService.LogAuthEventFailAsync(user.UserName!, AuthEventType.UnlockMethodAdd, srpResult.FailureReason);
            return ApiError.Result(srpResult.LockedOut ? ApiErrorCode.ACCOUNT_LOCKED : ApiErrorCode.PASSWORD_MISMATCH, 400);
        }

        var existing = await context.UserUnlockMethods.Where(x => x.UserId == user.Id && x.Type == UnlockMethodType.Passkey).Select(x => x.ExternalId!).ToListAsync();
        if (existing.Count >= MaxPasskeys)
        {
            return ApiError.Result(ApiErrorCode.INVALID_REQUEST, 400);
        }

        return Ok(new WebAuthnOptionsResponse { Options = webAuthn.BeginRegistration(user, existing) });
    }

    /// <summary>
    /// Finish enrolling a passkey: verify it and store the Account Key the client encrypted with its KEK.
    /// </summary>
    /// <param name="model">The created passkey and the encrypted Account Key.</param>
    /// <returns>The user's unlock methods, as <see cref="Get"/> returns them.</returns>
    [HttpPost("passkey")]
    public async Task<IActionResult> EnrollPasskey([FromBody] PasskeyUnlockEnrollRequest model)
    {
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        if (!webAuthn.IsAvailable)
        {
            return ApiError.Result(ApiErrorCode.CAPABILITY_NOT_AVAILABLE, 400);
        }

        if (string.IsNullOrEmpty(model.EncryptedName) || model.EncryptedName.Length > UserUnlockMethod.MaxEncryptedNameLength || string.IsNullOrEmpty(model.EncryptedAccountKey) || model.EncryptedAccountKey.Length > AccountKeysUpload.MaxWrappedKeyLength)
        {
            return ApiError.Result(ApiErrorCode.INVALID_REQUEST, 400);
        }

        if (!VaultKeyAlgorithms.TryParse(model.EncryptedAccountKeyAlgorithm, out var algorithm) || VaultKeyAlgorithms.IsAsymmetric(algorithm))
        {
            return ApiError.Result(ApiErrorCode.INVALID_ALGORITHM, 400);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        var registration = await webAuthn.CompleteRegistrationAsync(user, model.Credential, async id => !await context.UserUnlockMethods.AnyAsync(x => x.ExternalId == id));
        if (registration is null)
        {
            return ApiError.Result(ApiErrorCode.PASSKEY_VERIFICATION_FAILED, 400);
        }

        // Refuse a passkey that another AliasVault client itself stores: it would travel with every export and shared folder, and whoever holds it
        // can log in without password or 2FA and decrypt the Account Key, even after a password change.
        if (registration.Aaguid == AppInfo.PasskeyProviderAaguid)
        {
            return ApiError.Result(ApiErrorCode.PASSKEY_STORED_IN_ALIASVAULT, 400);
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var unlockMethod = new UserUnlockMethod
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Type = UnlockMethodType.Passkey,
            Algorithm = algorithm,
            EncryptedName = model.EncryptedName,
            EncryptedAccountKey = model.EncryptedAccountKey,
            ExternalId = registration.CredentialId,
            Metadata = new VaultKeyMetadata
            {
                EncryptionType = PasskeyEncryptionType,
                PublicKey = registration.PublicKey,
                SignCount = registration.SignCount,
                RelyingPartyId = webAuthn.RelyingPartyId,
            }.ToJson(),
            CreatedAt = now,
            UpdatedAt = now,
        };

        if (!await TryAddPasskeyAsync(context, unlockMethod))
        {
            return ApiError.Result(ApiErrorCode.INVALID_REQUEST, 400);
        }

        await authLoggingService.LogAuthEventSuccessAsync(user.UserName!, AuthEventType.UnlockMethodAdd);
        return Ok(await UnlockMethodHelper.GetResponseAsync(context, user, webAuthn));
    }

    /// <summary>
    /// Start removing an unlock method with the master password: get the SRP challenge to prove it with.
    /// </summary>
    /// <returns>The SRP challenge.</returns>
    [HttpGet("remove/initiate")]
    public async Task<IActionResult> InitiateRemoval()
    {
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        var credentials = await AuthHelper.GetUserLatestVaultEncryptionSettingsAsync(context, user);
        var serverEphemeral = AuthHelper.CreateSrpEphemeral(cache, user, SrpPurpose.UnlockMethodRemoval, credentials);

        return Ok(new PasswordChangeInitiateResponse(credentials.Salt, serverEphemeral, credentials.EncryptionType, credentials.EncryptionSettings, AuthHelper.GetSrpIdentity(user)));
    }

    /// <summary>
    /// Remove an unlock method, confirmed with the master password so a stolen session cannot remove it. The master password
    /// itself cannot be removed.
    /// </summary>
    /// <param name="id">The unlock method id.</param>
    /// <param name="model">The master password proof for the challenge of <see cref="InitiateRemoval"/>.</param>
    /// <returns>The user's unlock methods, also when the method was already gone.</returns>
    [HttpPost("{id:guid}/remove")]
    public async Task<IActionResult> Remove(Guid id, [FromBody] PasswordConfirmationRequest model)
    {
        var user = await GetCurrentUserAsync();
        if (user is null)
        {
            return ApiError.Result(ApiErrorCode.NOT_AUTHENTICATED, 401);
        }

        await using var context = await dbContextFactory.CreateDbContextAsync();
        var srpResult = await AuthHelper.ValidateStepUpAsync(cache, context, GetUserManager(), user, SrpPurpose.UnlockMethodRemoval, model.ClientPublicEphemeral, model.ClientSessionProof);
        if (srpResult.Session is null)
        {
            await authLoggingService.LogAuthEventFailAsync(user.UserName!, AuthEventType.UnlockMethodRemoval, srpResult.FailureReason);
            return ApiError.Result(srpResult.LockedOut ? ApiErrorCode.ACCOUNT_LOCKED : ApiErrorCode.PASSWORD_MISMATCH, 400);
        }

        if (await context.UserUnlockMethods.Where(x => x.Id == id && x.UserId == user.Id && x.Type != UnlockMethodType.Password).ExecuteDeleteAsync() > 0)
        {
            await authLoggingService.LogAuthEventSuccessAsync(user.UserName!, AuthEventType.UnlockMethodRemoval);
        }

        return Ok(await UnlockMethodHelper.GetResponseAsync(context, user, webAuthn));
    }

    /// <summary>
    /// Store a new passkey unlock method (up to the allowed limit), stamped with the master password's Account Key version.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="unlockMethod">The passkey unlock method to store.</param>
    /// <returns>False when the limit is reached, the credential id is taken, or the account has no master password row.</returns>
    private static async Task<bool> TryAddPasskeyAsync(AliasServerDbContext context, UserUnlockMethod unlockMethod)
    {
        var strategy = context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await context.Database.BeginTransactionAsync();
            await context.Database.AdvisoryLockAsync($"passkey-unlock:{unlockMethod.UserId}");

            if (await context.UserUnlockMethods.CountAsync(x => x.UserId == unlockMethod.UserId && x.Type == UnlockMethodType.Passkey) >= MaxPasskeys)
            {
                return false;
            }

            var accountKeyVersion = await context.UserUnlockMethods.Where(x => x.UserId == unlockMethod.UserId && x.Type == UnlockMethodType.Password).Select(x => (int?)x.AccountKeyVersion).FirstOrDefaultAsync();
            if (accountKeyVersion is null)
            {
                return false;
            }

            unlockMethod.AccountKeyVersion = accountKeyVersion.Value;

            context.UserUnlockMethods.Add(unlockMethod);
            try
            {
                await context.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                return false;
            }

            await transaction.CommitAsync();
            return true;
        });
    }
}
