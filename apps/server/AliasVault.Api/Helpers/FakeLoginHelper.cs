//-----------------------------------------------------------------------
// <copyright file="FakeLoginHelper.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Api.Helpers;

using System.Security.Cryptography;
using System.Text;
using AliasServerDb;
using AliasServerDb.Models;
using AliasVault.Api.Models;
using AliasVault.Cryptography;
using AliasVault.Shared.Server.Utilities;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Caching.Memory;
using SecureRemotePassword;

/// <summary>
/// Creates the SRP values for a username that does not exist, derived from an HMAC of the username under a server
/// secret, so they are the same on every request, API instance and restart, like those of a real account.
/// </summary>
public static class FakeLoginHelper
{
    /// <summary>
    /// How long failed logins are remembered while the username is not locked out.
    /// </summary>
    private static readonly TimeSpan FailureRetention = TimeSpan.FromHours(24);

    private static readonly Lock FailureLock = new();

    private static readonly Lazy<byte[]> ProfileKey = new(() => HKDF.DeriveKey(HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(SecretReader.GetJwtKey()), 32, info: Encoding.UTF8.GetBytes("AliasVault fake login profile")));

    /// <summary>
    /// Gets the fake login profile for a username that does not exist.
    /// </summary>
    /// <param name="username">The username as the client sent it.</param>
    /// <returns>The fake login profile.</returns>
    public static FakeLoginProfile Create(string username) => Create(ProfileKey.Value, username);

    /// <summary>
    /// Derives the fake login profile of a username from a key.
    /// </summary>
    /// <param name="key">The secret key.</param>
    /// <param name="username">The username as the client sent it.</param>
    /// <returns>The fake login profile.</returns>
    public static FakeLoginProfile Create(byte[] key, string username)
    {
        // Normalized like the username lookup, so usernames that resolve to the same account get the same profile.
        var digest = HMACSHA512.HashData(key, Encoding.UTF8.GetBytes(username.ToUpperInvariant()));

        // Uppercase hex and a lowercase version 4 GUID, like the salt and SRP identity current clients create.
        var salt = Convert.ToHexString(digest, 0, 32);
        var identityBytes = digest.AsSpan(32, 16).ToArray();
        identityBytes[6] = (byte)((identityBytes[6] & 0x0F) | 0x40);
        identityBytes[8] = (byte)((identityBytes[8] & 0x3F) | 0x80);
        var srpIdentity = new Guid(identityBytes, bigEndian: true).ToString();

        var client = new SrpClient();
        var verifier = client.DeriveVerifier(client.DerivePrivateKey(salt, srpIdentity, Convert.ToHexString(digest, 48, 16)));

        return new FakeLoginProfile(new AliasVaultUser { UserName = username, SrpIdentity = srpIdentity }, new UserSrpCredentials(salt, verifier, Defaults.EncryptionType, Defaults.EncryptionSettings));
    }

    /// <summary>
    /// Whether a username that does not exist is locked out, so a lockout does not reveal which usernames exist.
    /// </summary>
    /// <param name="cache">IMemoryCache instance.</param>
    /// <param name="profile">The fake login profile of the username.</param>
    /// <param name="lockout">The account lockout limits.</param>
    /// <returns>True while locked out.</returns>
    public static bool IsLockedOut(IMemoryCache cache, FakeLoginProfile profile, LockoutOptions lockout) => cache.Get<int>(FailureCacheKey(profile)) >= lockout.MaxFailedAccessAttempts;

    /// <summary>
    /// Counts a failed login. At the limit the count is kept for the lockout time, after which it starts again at zero.
    /// </summary>
    /// <param name="cache">IMemoryCache instance.</param>
    /// <param name="profile">The fake login profile of the username.</param>
    /// <param name="lockout">The account lockout limits.</param>
    public static void RecordFailure(IMemoryCache cache, FakeLoginProfile profile, LockoutOptions lockout)
    {
        lock (FailureLock)
        {
            var failures = cache.Get<int>(FailureCacheKey(profile)) + 1;
            cache.Set(FailureCacheKey(profile), failures, failures >= lockout.MaxFailedAccessAttempts ? lockout.DefaultLockoutTimeSpan : FailureRetention);
        }
    }

    private static string FailureCacheKey(FakeLoginProfile profile) => $"fake-login-failures_{profile.User.SrpIdentity}";
}
