//-----------------------------------------------------------------------
// <copyright file="SmsIngestResult.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

/// <summary>
/// The outcome of processing an inbound SMS message.
/// </summary>
public enum SmsIngestResult
{
    /// <summary>
    /// The message was encrypted and stored.
    /// </summary>
    Stored,

    /// <summary>
    /// The message was stored before; the provider retried its webhook.
    /// </summary>
    Duplicate,

    /// <summary>
    /// The receiving number is not a valid phone number or not in the pool.
    /// </summary>
    UnknownNumber,

    /// <summary>
    /// The receiving number is in the pool but not assigned to a vault.
    /// </summary>
    NotAssigned,

    /// <summary>
    /// The vault the number is assigned to has no published delivery key to encrypt for.
    /// </summary>
    NoDeliveryKey,
}
