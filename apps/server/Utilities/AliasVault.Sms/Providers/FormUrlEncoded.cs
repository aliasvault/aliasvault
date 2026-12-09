//-----------------------------------------------------------------------
// <copyright file="FormUrlEncoded.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// Parses application/x-www-form-urlencoded bodies without depending on ASP.NET, keeping repeated fields.
/// </summary>
internal static class FormUrlEncoded
{
    /// <summary>
    /// Parse a form-encoded body into its fields, in order.
    /// </summary>
    /// <param name="body">The raw body.</param>
    /// <returns>The decoded name/value pairs.</returns>
    public static List<KeyValuePair<string, string>> Parse(string body)
    {
        var fields = new List<KeyValuePair<string, string>>();
        foreach (var pair in body.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var separator = pair.IndexOf('=');
            var name = separator < 0 ? pair : pair[..separator];
            var value = separator < 0 ? string.Empty : pair[(separator + 1)..];
            fields.Add(new KeyValuePair<string, string>(Decode(name), Decode(value)));
        }

        return fields;
    }

    /// <summary>
    /// Get the first value of a field.
    /// </summary>
    /// <param name="fields">The parsed fields.</param>
    /// <param name="name">The field name, matched case-sensitively.</param>
    /// <returns>The value, or null when the field is absent.</returns>
    public static string? Get(IEnumerable<KeyValuePair<string, string>> fields, string name)
    {
        foreach (var field in fields)
        {
            if (field.Key == name)
            {
                return field.Value;
            }
        }

        return null;
    }

    private static string Decode(string value) => Uri.UnescapeDataString(value.Replace('+', ' '));
}
