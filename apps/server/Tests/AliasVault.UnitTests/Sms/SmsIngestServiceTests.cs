//-----------------------------------------------------------------------
// <copyright file="SmsIngestServiceTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Sms;

using AliasVault.Sms;

/// <summary>
/// Tests for the parts of SMS ingest that do not need a database.
/// </summary>
public class SmsIngestServiceTests
{
    /// <summary>
    /// Truncating never splits a surrogate pair, so an emoji at the cut is dropped whole instead of turning into a
    /// replacement character.
    /// </summary>
    [Test]
    public void TruncateDoesNotSplitSurrogatePairs()
    {
        var value = "abc\U0001F600def";

        Assert.Multiple(() =>
        {
            Assert.That(SmsIngestService.Truncate(value, 4), Is.EqualTo("abc"));
            Assert.That(SmsIngestService.Truncate(value, 5), Is.EqualTo("abc\U0001F600"));
            Assert.That(SmsIngestService.Truncate(value, 3), Is.EqualTo("abc"));
            Assert.That(SmsIngestService.Truncate(value, 100), Is.EqualTo(value));
        });
    }
}
