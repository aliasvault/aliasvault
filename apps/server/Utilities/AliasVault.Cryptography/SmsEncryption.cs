//-----------------------------------------------------------------------
// <copyright file="SmsEncryption.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Cryptography;

using AliasServerDb;
using AliasVault.Shared.Models.Enums;

/// <summary>
/// Encrypts incoming SMS messages for the delivery keys of the recipient vaults. Uses exactly the same scheme as
/// <see cref="EmailEncryption"/>: a fresh AES-256-GCM key per message, encrypted with RSA-OAEP-SHA256 for each delivery key.
/// </summary>
public static class SmsEncryption
{
    /// <summary>
    /// Encrypt the message contents with a fresh symmetric key, encrypted once per recipient vault's delivery key.
    /// </summary>
    /// <param name="message">The plaintext message.</param>
    /// <param name="deliveryKeys">The delivery keys of the vault the number is assigned to.</param>
    /// <returns>The message with every sensitive field encrypted.</returns>
    public static SmsMessage EncryptSms(SmsMessage message, IReadOnlyCollection<VaultManifestDeliveryKey> deliveryKeys)
    {
        var symmetricKey = Encryption.GenerateRandomSymmetricKey();

        message.From = Encryption.SymmetricEncrypt(message.From, symmetricKey);
        message.Body = Encryption.SymmetricEncrypt(message.Body, symmetricKey);

        foreach (var deliveryKey in deliveryKeys)
        {
            var encryptedSymmetricKey = deliveryKey.Algorithm switch
            {
                VaultKeyAlgorithm.RsaOaepSha256 => Encryption.EncryptSymmetricKeyWithRsa(symmetricKey, deliveryKey.PublicKey),
                _ => throw new NotSupportedException($"Delivery key algorithm {deliveryKey.Algorithm} is not supported."),
            };
            message.DecryptionKeys.Add(new SmsDecryptionKey { VaultManifestDeliveryKeyId = deliveryKey.Id, EncryptedSymmetricKey = encryptedSymmetricKey });
        }

        return message;
    }
}
