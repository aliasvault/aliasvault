//-----------------------------------------------------------------------
// <copyright file="ServerSmsSecretsTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Sms;

using AliasVault.Sms;

/// <summary>
/// Tests that the Twilio auth token is read like the other platform secrets: from the secrets directory in a
/// container, otherwise from an environment variable.
/// </summary>
[TestFixture]
[NonParallelizable]
public class ServerSmsSecretsTests
{
    private static readonly string[] Variables = ["DOTNET_RUNNING_IN_CONTAINER", "SECRETS_PATH", "TWILIO_AUTH_TOKEN"];

    private readonly Dictionary<string, string?> _saved = [];
    private string _secretsDir = null!;

    /// <summary>
    /// Save the environment variables the tests change, and create an empty secrets directory.
    /// </summary>
    [SetUp]
    public void Setup()
    {
        foreach (var name in Variables)
        {
            _saved[name] = Environment.GetEnvironmentVariable(name);
            Environment.SetEnvironmentVariable(name, null);
        }

        _secretsDir = Directory.CreateTempSubdirectory("aliasvault-secrets-").FullName;
    }

    /// <summary>
    /// Restore the environment variables and remove the secrets directory.
    /// </summary>
    [TearDown]
    public void TearDown()
    {
        foreach (var (name, value) in _saved)
        {
            Environment.SetEnvironmentVariable(name, value);
        }

        Directory.Delete(_secretsDir, true);
    }

    /// <summary>
    /// Outside a container the token comes from the TWILIO_AUTH_TOKEN environment variable.
    /// </summary>
    [Test]
    public void OutsideContainerReadsEnvironmentVariable()
    {
        var secrets = new ServerSmsSecrets();
        Assert.That(secrets.GetTwilioAuthToken(), Is.Null);

        Environment.SetEnvironmentVariable("TWILIO_AUTH_TOKEN", " env-token ");
        Assert.Multiple(() =>
        {
            Assert.That(secrets.GetTwilioAuthToken(), Is.EqualTo("env-token"));
            Assert.That(secrets.TwilioAuthTokenLocation, Does.Contain("TWILIO_AUTH_TOKEN"));
        });
    }

    /// <summary>
    /// In a container the token comes from twilio_auth_token in the secrets directory, is trimmed, and a change to the
    /// file is picked up on the next read. The environment variable is ignored there, like for the other secrets.
    /// </summary>
    [Test]
    public void InContainerReadsSecretFile()
    {
        Environment.SetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER", "true");
        Environment.SetEnvironmentVariable("SECRETS_PATH", _secretsDir);
        Environment.SetEnvironmentVariable("TWILIO_AUTH_TOKEN", "env-token");
        var secrets = new ServerSmsSecrets();
        var file = Path.Combine(_secretsDir, "twilio_auth_token");

        Assert.That(secrets.GetTwilioAuthToken(), Is.Null);

        File.WriteAllText(file, "file-token\n");
        Assert.That(secrets.GetTwilioAuthToken(), Is.EqualTo("file-token"));

        File.WriteAllText(file, "rotated-token");
        Assert.Multiple(() =>
        {
            Assert.That(secrets.GetTwilioAuthToken(), Is.EqualTo("rotated-token"));
            Assert.That(secrets.TwilioAuthTokenLocation, Is.EqualTo(file));
        });
    }
}
