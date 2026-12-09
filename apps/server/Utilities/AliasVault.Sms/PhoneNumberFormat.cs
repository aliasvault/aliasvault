//-----------------------------------------------------------------------
// <copyright file="PhoneNumberFormat.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

using System.Text.RegularExpressions;

/// <summary>
/// E.164 phone number handling. Numbers are stored and matched in E.164 so the provider's formatting never decides
/// whether a message finds its number.
/// </summary>
public static partial class PhoneNumberFormat
{
    /// <summary>
    /// Normalize a phone number to E.164 by removing common separators, and check the result.
    /// </summary>
    /// <param name="input">The phone number, e.g. "+1 (555) 123-4567".</param>
    /// <param name="normalized">The E.164 number, e.g. "+15551234567".</param>
    /// <returns>True when the input is a valid E.164 number.</returns>
    public static bool TryNormalize(string? input, out string normalized)
    {
        normalized = string.Empty;
        if (string.IsNullOrWhiteSpace(input))
        {
            return false;
        }

        var candidate = SeparatorRegex().Replace(input.Trim(), string.Empty);
        if (!E164Regex().IsMatch(candidate))
        {
            return false;
        }

        normalized = candidate;
        return true;
    }

    [GeneratedRegex(@"[\s\-\.\(\)]", RegexOptions.NonBacktracking)]
    private static partial Regex SeparatorRegex();

    [GeneratedRegex(@"^\+[1-9][0-9]{6,14}$", RegexOptions.NonBacktracking)]
    private static partial Regex E164Regex();
}
