//-----------------------------------------------------------------------
// <copyright file="SmsMessage.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb;

using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// An incoming SMS message. The sender and body are encrypted at rest with a per-message symmetric key, which is
/// itself encrypted for the delivery key of the vault the number was assigned to on arrival (see <see cref="SmsDecryptionKey"/>).
/// </summary>
[Index(nameof(PhoneNumberId), nameof(DateSystem))]
[Index(nameof(DateSystem))]
[Index(nameof(Provider), nameof(ProviderMessageId), IsUnique = true)]
public class SmsMessage
{
    /// <summary>
    /// Gets or sets the ID.
    /// </summary>
    public int Id { get; set; }

    /// <summary>
    /// Gets or sets the number the message was sent to.
    /// </summary>
    public Guid PhoneNumberId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to the number the message was sent to.
    /// </summary>
    [ForeignKey("PhoneNumberId")]
    public virtual PhoneNumber PhoneNumber { get; set; } = null!;

    /// <summary>
    /// Gets or sets the encrypted copies of the symmetric key the message is encrypted with.
    /// </summary>
    public virtual List<SmsDecryptionKey> DecryptionKeys { get; set; } = [];

    /// <summary>
    /// Gets or sets the sender (a phone number or alphanumeric sender ID). Encrypted.
    /// </summary>
    public string From { get; set; } = null!;

    /// <summary>
    /// Gets or sets the message text. Encrypted.
    /// </summary>
    public string Body { get; set; } = null!;

    /// <summary>
    /// Gets or sets the name of the provider the message came in through.
    /// </summary>
    [StringLength(30)]
    public string Provider { get; set; } = null!;

    /// <summary>
    /// Gets or sets the provider's identifier for the message (for Twilio the MessageSid). Providers retry webhooks,
    /// so this is unique per provider to store each message once.
    /// </summary>
    [StringLength(100)]
    public string ProviderMessageId { get; set; } = null!;

    /// <summary>
    /// Gets or sets the system date and time when the message was received.
    /// </summary>
    public DateTime DateSystem { get; set; }
}
