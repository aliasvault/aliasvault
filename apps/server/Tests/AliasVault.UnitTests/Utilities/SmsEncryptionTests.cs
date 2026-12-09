//-----------------------------------------------------------------------
// <copyright file="SmsEncryptionTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Utilities;

using AliasServerDb;
using AliasVault.Cryptography;
using AliasVault.Shared.Models.Enums;
using AliasVault.Tests.Shared;

/// <summary>
/// Tests for the SmsEncryption class.
/// </summary>
public class SmsEncryptionTests
{
    /// <summary>
    /// The sender and body are encrypted at rest and decrypt back with the vault's private key, through the same
    /// key unwrapping clients use for email.
    /// </summary>
    [Test]
    public void EncryptDecryptSmsRoundtrip()
    {
        var message = new SmsMessage
        {
            From = "+15557654321",
            Body = "Your verification code is 123456 ✓",
            Provider = "twilio",
            ProviderMessageId = "SM11111111111111111111111111111111",
            DateSystem = DateTime.UtcNow,
        };
        var deliveryKey = new VaultManifestDeliveryKey { Id = Guid.NewGuid(), VaultManifestId = Guid.NewGuid(), Algorithm = VaultKeyAlgorithm.RsaOaepSha256, PublicKey = RsaEncryptionTests.PublicKey, IsPrimary = true };

        var encrypted = SmsEncryption.EncryptSms(message, [deliveryKey]);

        Assert.Multiple(() =>
        {
            Assert.That(encrypted.From, Is.Not.EqualTo("+15557654321"), "From should be encrypted at rest.");
            Assert.That(encrypted.Body, Does.Not.Contain("123456"), "Body should be encrypted at rest.");
            Assert.That(encrypted.DecryptionKeys, Has.Count.EqualTo(1));
            Assert.That(encrypted.DecryptionKeys[0].VaultManifestDeliveryKeyId, Is.EqualTo(deliveryKey.Id));
        });

        var symmetricKey = TestDecryption.DecryptSymmetricKeyWithRsa(encrypted.DecryptionKeys[0].EncryptedSymmetricKey, RsaEncryptionTests.PrivateKey);
        Assert.Multiple(() =>
        {
            Assert.That(Encryption.SymmetricDecrypt(encrypted.From, symmetricKey), Is.EqualTo("+15557654321"));
            Assert.That(Encryption.SymmetricDecrypt(encrypted.Body, symmetricKey), Is.EqualTo("Your verification code is 123456 ✓"));
        });
    }

    /// <summary>
    /// Each message gets its own symmetric key, so identical messages produce different ciphertexts.
    /// </summary>
    [Test]
    public void EncryptSmsUsesFreshKeyPerMessage()
    {
        var deliveryKey = new VaultManifestDeliveryKey { Id = Guid.NewGuid(), VaultManifestId = Guid.NewGuid(), Algorithm = VaultKeyAlgorithm.RsaOaepSha256, PublicKey = RsaEncryptionTests.PublicKey, IsPrimary = true };
        SmsMessage Create() => new() { From = "+15557654321", Body = "same", Provider = "twilio", ProviderMessageId = Guid.NewGuid().ToString(), DateSystem = DateTime.UtcNow };

        var first = SmsEncryption.EncryptSms(Create(), [deliveryKey]);
        var second = SmsEncryption.EncryptSms(Create(), [deliveryKey]);

        var firstKey = TestDecryption.DecryptSymmetricKeyWithRsa(first.DecryptionKeys[0].EncryptedSymmetricKey, RsaEncryptionTests.PrivateKey);
        var secondKey = TestDecryption.DecryptSymmetricKeyWithRsa(second.DecryptionKeys[0].EncryptedSymmetricKey, RsaEncryptionTests.PrivateKey);
        Assert.Multiple(() =>
        {
            Assert.That(first.Body, Is.Not.EqualTo(second.Body));
            Assert.That(firstKey, Is.Not.EqualTo(secondKey));
        });
    }
}
