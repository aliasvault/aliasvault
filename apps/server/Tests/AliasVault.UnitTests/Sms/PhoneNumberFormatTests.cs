//-----------------------------------------------------------------------
// <copyright file="PhoneNumberFormatTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Sms;

using AliasVault.Sms;

/// <summary>
/// Tests for E.164 phone number normalization.
/// </summary>
public class PhoneNumberFormatTests
{
    /// <summary>
    /// Common separators are removed and the result is E.164.
    /// </summary>
    /// <param name="input">The input number.</param>
    /// <param name="expected">The expected E.164 number.</param>
    [TestCase("+15551234567", "+15551234567")]
    [TestCase("+1 (555) 123-4567", "+15551234567")]
    [TestCase(" +44 20 7946 0958 ", "+442079460958")]
    [TestCase("+31.6.12345678", "+31612345678")]
    public void TryNormalizeAcceptsValidNumbers(string input, string expected)
    {
        Assert.Multiple(() =>
        {
            Assert.That(PhoneNumberFormat.TryNormalize(input, out var normalized), Is.True);
            Assert.That(normalized, Is.EqualTo(expected));
        });
    }

    /// <summary>
    /// Numbers without a country code, with letters, or of impossible length are rejected.
    /// </summary>
    /// <param name="input">The input number.</param>
    [TestCase(null)]
    [TestCase("")]
    [TestCase("5551234567")]
    [TestCase("+0551234567")]
    [TestCase("+1555CALLNOW")]
    [TestCase("+12345")]
    [TestCase("+1234567890123456")]
    public void TryNormalizeRejectsInvalidNumbers(string? input)
    {
        Assert.That(PhoneNumberFormat.TryNormalize(input, out _), Is.False);
    }
}
