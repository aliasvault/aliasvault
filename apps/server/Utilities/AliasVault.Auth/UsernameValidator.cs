//-----------------------------------------------------------------------
// <copyright file="UsernameValidator.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Auth;

using System.Collections.Frozen;
using System.Net.Mail;
using AliasServerDb;
using AliasVault.Shared.Models.Enums;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// The rules a username must meet, shared by registration and username changes.
/// </summary>
public static class UsernameValidator
{
    /// <summary>
    /// Minimum username length.
    /// </summary>
    public const int MinimumLength = 3;

    /// <summary>
    /// Maximum username length.
    /// </summary>
    public const int MaximumLength = 40;

    /// <summary>
    /// Usernames no account may use, such as that of the default admin user.
    /// </summary>
    private static readonly FrozenSet<string> ReservedUsernames = new[] { "admin" }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// The characters ASP.NET Identity accepts in a username by default.
    /// </summary>
    private static readonly string AllowedCharacters = new UserOptions().AllowedUserNameCharacters;

    /// <summary>
    /// Checks a username against the format rules; whether it is free is checked by <see cref="IsTakenAsync"/>.
    /// </summary>
    /// <param name="username">The username to check.</param>
    /// <returns>The error code, or null when the username is valid.</returns>
    public static ApiErrorCode? ValidateFormat(string username)
    {
        if (string.IsNullOrWhiteSpace(username))
        {
            return ApiErrorCode.USERNAME_EMPTY_OR_WHITESPACE;
        }

        if (username.Length < MinimumLength)
        {
            return ApiErrorCode.USERNAME_TOO_SHORT;
        }

        if (username.Length > MaximumLength)
        {
            return ApiErrorCode.USERNAME_TOO_LONG;
        }

        // Reserved names answer as taken; the default admin user lives in another table, so the unique index cannot catch it.
        if (ReservedUsernames.Contains(username))
        {
            return ApiErrorCode.USERNAME_ALREADY_IN_USE;
        }

        if (!username.All(AllowedCharacters.Contains))
        {
            return ApiErrorCode.USERNAME_INVALID_CHARACTERS;
        }

        if (username.Contains('@'))
        {
            try
            {
                return new MailAddress(username).Address == username ? null : ApiErrorCode.USERNAME_INVALID_EMAIL;
            }
            catch (FormatException)
            {
                return ApiErrorCode.USERNAME_INVALID_EMAIL;
            }
        }

        return username.All(char.IsLetterOrDigit) ? null : ApiErrorCode.USERNAME_INVALID_CHARACTERS;
    }

    /// <summary>
    /// Whether another account currently uses the username. Previous usernames are not reserved: a renamed account frees its old one.
    /// </summary>
    /// <param name="context">Database context.</param>
    /// <param name="username">The username to check.</param>
    /// <param name="exceptUserId">The account to leave out; null checks all accounts.</param>
    /// <returns>True when the username is taken.</returns>
    public static async Task<bool> IsTakenAsync(AliasServerDbContext context, string username, string? exceptUserId = null)
    {
        var upper = UsernameHelper.NormalizeUsername(username).ToUpperInvariant();
        return await context.AliasVaultUsers.AnyAsync(u => u.NormalizedUserName == upper && u.Id != exceptUserId);
    }
}
