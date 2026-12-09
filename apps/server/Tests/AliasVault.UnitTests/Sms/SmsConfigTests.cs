//-----------------------------------------------------------------------
// <copyright file="SmsConfigTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Sms;

using AliasVault.Sms;

/// <summary>
/// Tests for the SMS configuration.
/// </summary>
public class SmsConfigTests
{
    /// <summary>
    /// An absolute http(s) base URL is accepted, and the webhook path is appended to it.
    /// </summary>
    /// <param name="value">The configured base URL.</param>
    /// <param name="expectedWebhookUrl">The expected webhook URL.</param>
    [TestCase("https://vault.example.com/api", "https://vault.example.com/api/v2/SmsWebhook/twilio")]
    [TestCase("https://vault.example.com/api/", "https://vault.example.com/api/v2/SmsWebhook/twilio")]
    [TestCase(" http://localhost:5000 ", "http://localhost:5000/v2/SmsWebhook/twilio")]
    public void WebhookBaseUrlAcceptsHttpUrls(string value, string expectedWebhookUrl)
    {
        var config = new SmsConfig { Provider = "twilio", WebhookBaseUrl = SmsConfig.ParseWebhookBaseUrl(value) };

        Assert.That(config.GetWebhookUrl("twilio"), Is.EqualTo(expectedWebhookUrl));
    }

    /// <summary>
    /// Base URLs the webhook path cannot be appended to are rejected, which makes startup fail with a clear message.
    /// </summary>
    /// <param name="value">The configured base URL.</param>
    [TestCase(null)]
    [TestCase("")]
    [TestCase("vault.example.com/api")]
    [TestCase("https://vault.example.com/api?tenant=1")]
    [TestCase("https://vault.example.com/api#fragment")]
    [TestCase("ftp://vault.example.com/api")]
    public void WebhookBaseUrlRejectsUnusableValues(string? value)
    {
        Assert.That(SmsConfig.ParseWebhookBaseUrl(value), Is.Null);
    }

    /// <summary>
    /// Pull mode needs no public URL; push mode does.
    /// </summary>
    [Test]
    public void PullModeIsEnabledWithoutWebhookBaseUrl()
    {
        Assert.Multiple(() =>
        {
            Assert.That(new SmsConfig { Provider = "twilio", DeliveryMode = SmsDeliveryMode.Pull }.IsEnabled, Is.True);
            Assert.That(new SmsConfig { Provider = "twilio", DeliveryMode = SmsDeliveryMode.Push }.IsEnabled, Is.False);
            Assert.That(new SmsConfig { DeliveryMode = SmsDeliveryMode.Pull }.IsEnabled, Is.False);
        });
    }

    /// <summary>
    /// Only "pull" selects pull mode; anything else, including no value from before pull mode existed, is push.
    /// </summary>
    /// <param name="value">The stored value.</param>
    /// <param name="expected">The expected mode.</param>
    [TestCase("pull", SmsDeliveryMode.Pull)]
    [TestCase(" PULL ", SmsDeliveryMode.Pull)]
    [TestCase("push", SmsDeliveryMode.Push)]
    [TestCase(null, SmsDeliveryMode.Push)]
    [TestCase("other", SmsDeliveryMode.Push)]
    public void DeliveryModeParsesStoredValue(string? value, SmsDeliveryMode expected)
    {
        Assert.That(SmsConfig.ParseDeliveryMode(value), Is.EqualTo(expected));
    }

    /// <summary>
    /// The poll interval is clamped to the allowed range, and falls back to the default when missing or invalid.
    /// </summary>
    /// <param name="value">The stored value.</param>
    /// <param name="expectedSeconds">The expected interval in seconds.</param>
    [TestCase("45", 45)]
    [TestCase("1", 10)]
    [TestCase("999999", 3600)]
    [TestCase(null, 30)]
    [TestCase("soon", 30)]
    public void PollIntervalParsesAndClamps(string? value, int expectedSeconds)
    {
        Assert.That(SmsConfig.ParsePollInterval(value), Is.EqualTo(TimeSpan.FromSeconds(expectedSeconds)));
    }
}
