//-----------------------------------------------------------------------
// <copyright file="UsernameValidatorTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Utilities;

using AliasVault.Auth;
using AliasVault.Shared.Models.Enums;

/// <summary>
/// Tests for the username format rules.
/// </summary>
public class UsernameValidatorTests
{
    /// <summary>
    /// Letters, digits and . _ - + @ are valid; a username does not have to be, nor is checked as, an email address.
    /// </summary>
    /// <param name="username">The username.</param>
    [TestCase("johndoe")]
    [TestCase("john2")]
    [TestCase("john-doe")]
    [TestCase("john_doe")]
    [TestCase("john.doe")]
    [TestCase("john+doe")]
    [TestCase("zz-anon-user-002257811")]
    [TestCase("john-doe+test@example.com")]
    [TestCase("john@doe")]
    [TestCase("john@@doe")]
    public void ValidUsernames(string username)
    {
        Assert.That(UsernameValidator.ValidateFormat(username), Is.Null);
    }

    /// <summary>
    /// Characters outside the allowed set are invalid, wherever they are.
    /// </summary>
    /// <param name="username">The username.</param>
    [TestCase("john doe")]
    [TestCase("johné")]
    [TestCase("john!doe")]
    [TestCase("-john!")]
    public void InvalidCharacters(string username)
    {
        Assert.That(UsernameValidator.ValidateFormat(username), Is.EqualTo(ApiErrorCode.USERNAME_INVALID_CHARACTERS));
    }

    /// <summary>
    /// Allowed characters other than letters and digits are invalid at the start or end.
    /// </summary>
    /// <param name="username">The username.</param>
    [TestCase("-john")]
    [TestCase("john-")]
    [TestCase(".john")]
    [TestCase("john.")]
    [TestCase("_john")]
    [TestCase("@john")]
    [TestCase("john@")]
    [TestCase("+john")]
    public void InvalidStartOrEnd(string username)
    {
        Assert.That(UsernameValidator.ValidateFormat(username), Is.EqualTo(ApiErrorCode.USERNAME_INVALID_START_OR_END));
    }
}
