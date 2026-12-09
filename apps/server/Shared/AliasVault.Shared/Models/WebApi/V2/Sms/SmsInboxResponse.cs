//-----------------------------------------------------------------------
// <copyright file="SmsInboxResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Sms;

using AliasVault.Shared.Models.WebApi.V2.Email;

/// <summary>
/// One page of the caller's SMS messages, newest first. Same shape as the email <see cref="InboxResponse"/>.
/// </summary>
public class SmsInboxResponse
{
    /// <summary>
    /// Gets or sets requested page number.
    /// </summary>
    public int CurrentPage { get; set; }

    /// <summary>
    /// Gets or sets requested page size.
    /// </summary>
    public int PageSize { get; set; }

    /// <summary>
    /// Gets or sets total number of messages.
    /// </summary>
    public int TotalRecords { get; set; }

    /// <summary>
    /// Gets or sets the public keys referenced by the decryption keys of the returned messages, sent once for the whole
    /// response. A decryption key's <see cref="EmailDecryptionKeyApiModel.KeyIndex"/> is its position in this list.
    /// </summary>
    public List<string> PublicKeys { get; set; } = [];

    /// <summary>
    /// Gets or sets the messages.
    /// </summary>
    public List<SmsMessageApiModel> Messages { get; set; } = [];
}
