//-----------------------------------------------------------------------
// <copyright file="WebAuthnService.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Services;

using System.Text;
using System.Text.Json;
using AliasServerDb;
using AliasVault.Api.Models;
using AliasVault.Shared;
using Fido2NetLib;
using Fido2NetLib.Objects;
using Microsoft.Extensions.Caching.Memory;

/// <summary>
/// Issues the WebAuthn options for enrolling a passkey and for logging in with one, and verifies the responses to them.
/// </summary>
/// <param name="config">Config instance.</param>
/// <param name="cache">IMemoryCache instance.</param>
public class WebAuthnService(Config config, IMemoryCache cache)
{
    /// <summary>
    /// How long a client has to answer the options it was given.
    /// </summary>
    private static readonly TimeSpan OptionsLifetime = TimeSpan.FromMinutes(5);

    private readonly Fido2? _fido2 = CreateFido2(config);

    /// <summary>
    /// Gets a value indicating whether this server is set up for WebAuthn.
    /// </summary>
    public bool IsAvailable => _fido2 is not null;

    /// <summary>
    /// Gets the relying party id credentials are bound to, or null when WebAuthn is not set up.
    /// </summary>
    public string? RelyingPartyId => _fido2 is null ? null : new Uri(config.WebAuthnOrigins[0]).Host;

    /// <summary>
    /// Create the options for creating a passkey. A passkey logs in and decrypts the Account Key by itself, so it must verify
    /// the user (PIN or biometrics) and be discoverable, which lets a login work without a username.
    /// </summary>
    /// <param name="user">The user enrolling it.</param>
    /// <param name="existingCredentialIds">The user's passkeys, which the authenticator must not hold already.</param>
    /// <returns>The creation options in their WebAuthn JSON form.</returns>
    public JsonElement BeginRegistration(AliasVaultUser user, IEnumerable<byte[]> existingCredentialIds)
    {
        var options = Fido2().RequestNewCredential(new RequestNewCredentialParams
        {
            User = new Fido2User { Id = Encoding.UTF8.GetBytes(user.Id), Name = user.UserName!, DisplayName = user.UserName! },
            ExcludeCredentials = existingCredentialIds.Select(id => new PublicKeyCredentialDescriptor(id)).ToList(),
            AuthenticatorSelection = new AuthenticatorSelection { ResidentKey = ResidentKeyRequirement.Required, UserVerification = UserVerificationRequirement.Required },
            AttestationPreference = AttestationConveyancePreference.None,
        });

        var json = options.ToJson();
        cache.Set(RegistrationCacheKey(user), json, OptionsLifetime);
        return JsonSerializer.Deserialize<JsonElement>(json);
    }

    /// <summary>
    /// Verify the credential a client created for the options of <see cref="BeginRegistration"/>.
    /// </summary>
    /// <param name="user">The user enrolling it.</param>
    /// <param name="credential">The attestation response in its WebAuthn JSON form.</param>
    /// <param name="isCredentialIdUnused">Whether no stored credential has this id yet.</param>
    /// <returns>The verified credential, or null when there are no pending options or the response does not verify.</returns>
    public async Task<WebAuthnRegistration?> CompleteRegistrationAsync(AliasVaultUser user, JsonElement credential, Func<byte[], Task<bool>> isCredentialIdUnused)
    {
        var optionsJson = TakeOptions(RegistrationCacheKey(user));
        if (optionsJson is null)
        {
            return null;
        }

        try
        {
            var response = credential.Deserialize<AuthenticatorAttestationRawResponse>();
            if (response is null)
            {
                return null;
            }

            var result = await Fido2().MakeNewCredentialAsync(new MakeNewCredentialParams
            {
                AttestationResponse = response,
                OriginalOptions = CredentialCreateOptions.FromJson(optionsJson),
                IsCredentialIdUniqueToUserCallback = async (args, _) => await isCredentialIdUnused(args.CredentialId),
            });
            return new WebAuthnRegistration(result.Id, result.PublicKey, result.SignCount, result.AaGuid);
        }
        catch (Exception ex) when (ex is Fido2VerificationException or JsonException or FormatException or ArgumentException)
        {
            return null;
        }
    }

    /// <summary>
    /// Create the options for a login with a passkey. No account is named: the passkey the user picks identifies it.
    /// </summary>
    /// <param name="loginSessionId">The id of this login attempt.</param>
    /// <returns>The request options in their WebAuthn JSON form.</returns>
    public JsonElement BeginPasskeyLogin(string loginSessionId)
    {
        var options = Fido2().GetAssertionOptions(new GetAssertionOptionsParams { AllowedCredentials = [], UserVerification = UserVerificationRequirement.Required });

        var json = options.ToJson();
        cache.Set(PasskeyLoginCacheKey(loginSessionId), json, OptionsLifetime);
        return JsonSerializer.Deserialize<JsonElement>(json);
    }

    /// <summary>
    /// Verify the assertion a client made for the options of <see cref="BeginPasskeyLogin"/>.
    /// </summary>
    /// <param name="loginSessionId">The id of the login attempt.</param>
    /// <param name="credential">The assertion response in its WebAuthn JSON form.</param>
    /// <param name="findPasskey">Looks up the passkey unlock method with a credential id.</param>
    /// <returns>The verified assertion, or null when there are no pending options or the response does not verify.</returns>
    public async Task<WebAuthnAssertion?> CompletePasskeyLoginAsync(string loginSessionId, JsonElement credential, Func<byte[], Task<UserUnlockMethod?>> findPasskey)
    {
        return await VerifyAssertionAsync(TakeOptions(PasskeyLoginCacheKey(loginSessionId)), credential, findPasskey);
    }

    private static Fido2? CreateFido2(Config config)
    {
        if (config.WebAuthnOrigins.Count == 0)
        {
            return null;
        }

        // The store extensions assert the web app's relying party id, but sign with their own origin.
        var origins = config.WebAuthnOrigins.Concat(AppInfo.BrowserExtensionOrigins).ToHashSet();
        return new Fido2(new Fido2Configuration { RPID = new Uri(config.WebAuthnOrigins[0]).Host, RPName = "AliasVault", Origins = origins });
    }

    private static string RegistrationCacheKey(AliasVaultUser user) => $"webauthn:register:{user.Id}";

    private static string PasskeyLoginCacheKey(string loginSessionId) => $"webauthn:passkey-login:{loginSessionId}";

    private Fido2 Fido2() => _fido2 ?? throw new InvalidOperationException("WebAuthn is not configured (WEBAUTHN_ORIGIN).");

    /// <summary>
    /// Verify an assertion against the options it answers and the public key of the passkey that signed it.
    /// </summary>
    /// <param name="optionsJson">The options the client was given, or null when none are pending.</param>
    /// <param name="credential">The assertion response in its WebAuthn JSON form.</param>
    /// <param name="findCredential">Looks up the passkey unlock method with a credential id.</param>
    /// <returns>The verified assertion, or null when there are no options, the passkey is unknown or the response does not verify.</returns>
    private async Task<WebAuthnAssertion?> VerifyAssertionAsync(string? optionsJson, JsonElement credential, Func<byte[], Task<UserUnlockMethod?>> findCredential)
    {
        if (optionsJson is null)
        {
            return null;
        }

        try
        {
            var response = credential.Deserialize<AuthenticatorAssertionRawResponse>();
            var stored = response is null ? null : await findCredential(response.RawId);
            var metadata = VaultKeyMetadata.Parse(stored?.Metadata);
            if (stored is null || metadata.PublicKey is null)
            {
                return null;
            }

            // A passkey reports the account it was created for, which must be the one it is stored under.
            var result = await Fido2().MakeAssertionAsync(new MakeAssertionParams
            {
                AssertionResponse = response!,
                OriginalOptions = AssertionOptions.FromJson(optionsJson),
                StoredPublicKey = metadata.PublicKey,
                StoredSignatureCounter = (uint)(metadata.SignCount ?? 0),
                IsUserHandleOwnerOfCredentialIdCallback = (args, _) => Task.FromResult(args.UserHandle is not null && args.UserHandle.AsSpan().SequenceEqual(Encoding.UTF8.GetBytes(stored.UserId))),
            });
            return new WebAuthnAssertion(stored, result.SignCount);
        }
        catch (Exception ex) when (ex is Fido2VerificationException or JsonException or FormatException or ArgumentException)
        {
            return null;
        }
    }

    private string? TakeOptions(string cacheKey)
    {
        if (!cache.TryGetValue(cacheKey, out string? optionsJson))
        {
            return null;
        }

        cache.Remove(cacheKey);
        return optionsJson;
    }
}
