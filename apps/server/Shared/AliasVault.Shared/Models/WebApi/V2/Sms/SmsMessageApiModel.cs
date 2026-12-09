//-----------------------------------------------------------------------
// <copyright file="SmsMessageApiModel.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Sms;

using AliasVault.Shared.Models.WebApi.V2.Email;

/// <summary>
/// An SMS message as returned to the client. <see cref="From"/> and <see cref="Body"/> are encrypted with the message's
/// symmetric key, which is delivered in <see cref="DecryptionKeys"/> exactly like an email's.
/// </summary>
public class SmsMessageApiModel
{
    /// <summary>
    /// Gets or sets the ID.
    /// </summary>
    public int Id { get; set; }

    /// <summary>
    /// Gets or sets the number the message was sent to, in E.164 format.
    /// </summary>
    public string To { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets the encrypted sender.
    /// </summary>
    public string From { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets the encrypted message text.
    /// </summary>
    public string Body { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets when the server received the message.
    /// </summary>
    public DateTime DateSystem { get; set; }

    /// <summary>
    /// Gets or sets the encrypted copies of the message's symmetric key the caller can decrypt, referring to the
    /// response-level public key table by index.
    /// </summary>
    public List<EmailDecryptionKeyApiModel> DecryptionKeys { get; set; } = [];
}
