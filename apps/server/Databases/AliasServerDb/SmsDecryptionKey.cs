//-----------------------------------------------------------------------
// <copyright file="SmsDecryptionKey.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb;

using System.ComponentModel.DataAnnotations.Schema;

/// <summary>
/// The symmetric key of an SMS message, encrypted for one vault delivery key. Mirrors <see cref="EmailDecryptionKey"/>.
/// </summary>
public class SmsDecryptionKey
{
    /// <summary>
    /// Gets or sets the message this decryption key belongs to.
    /// </summary>
    public int SmsMessageId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to the message this decryption key belongs to.
    /// </summary>
    [ForeignKey("SmsMessageId")]
    public virtual SmsMessage SmsMessage { get; set; } = null!;

    /// <summary>
    /// Gets or sets the vault delivery key whose public half encrypted this decryption key.
    /// </summary>
    public Guid VaultManifestDeliveryKeyId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to the vault delivery key whose public half encrypted this decryption key.
    /// </summary>
    [ForeignKey("VaultManifestDeliveryKeyId")]
    public virtual VaultManifestDeliveryKey VaultManifestDeliveryKey { get; set; } = null!;

    /// <summary>
    /// Gets or sets the message's symmetric key, encrypted with the delivery key's public half.
    /// </summary>
    public string EncryptedSymmetricKey { get; set; } = null!;
}
