//-----------------------------------------------------------------------
// <copyright file="AuthFailureReason.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb.Models;

/// <summary>
/// Represents the reason for an authentication failure.
/// </summary>
public enum AuthFailureReason
{
    /// <summary>
    /// Indicates that the provided username was invalid or not found.
    /// </summary>
    InvalidUsername = 1,

    /// <summary>
    /// Indicates that the provided password was incorrect.
    /// </summary>
    InvalidPassword = 2,

    /// <summary>
    /// Indicates that the account is locked, possibly due to too many failed attempts.
    /// </summary>
    AccountLocked = 3,

    /// <summary>
    /// Indicates that the provided two-factor authentication code was invalid.
    /// </summary>
    InvalidTwoFactorCode = 4,

    /// <summary>
    /// Indicates that the provided account recovery code was invalid.
    /// </summary>
    InvalidRecoveryCode = 5,

    /// <summary>
    /// Indicates that the provided refresh token was invalid.
    /// </summary>
    InvalidRefreshToken = 6,

    /// <summary>
    /// Indicates that the account is manually blocked by an administrator.
    /// </summary>
    AccountBlocked = 7,

    /// <summary>
    /// Indicates that the registration attempt was blocked due to IP-based rate limiting.
    /// </summary>
    RegistrationRateLimitExceeded = 8,

    /// <summary>
    /// Indicates that the attempt was blocked because the originating IP address is on the blocklist.
    /// </summary>
    IpBlocked = 9,

    /// <summary>
    /// Indicates that no active SRP session existed for the user, meaning no login was initiated or it expired.
    /// </summary>
    SrpSessionNotFound = 10,

    /// <summary>
    /// Indicates that the mobile login attempt was blocked because the client created too many
    /// mobile login requests in a short period.
    /// </summary>
    MobileLoginRateLimitExceeded = 11,

    /// <summary>
    /// Indicates that the mobile login request was declined on the mobile device.
    /// </summary>
    MobileLoginDeclined = 12,

    /// <summary>
    /// Indicates that the registration used an invite code that is unknown, expired or used up.
    /// </summary>
    InvalidInviteCode = 13,

    /// <summary>
    /// Indicates that the login attempt was blocked because the client IP started too many logins in a short period.
    /// </summary>
    LoginRateLimitExceeded = 14,

    /// <summary>
    /// Indicates that the failure reason was unknown.
    /// </summary>
    Unknown = 99,
}
