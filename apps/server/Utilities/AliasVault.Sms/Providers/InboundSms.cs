//-----------------------------------------------------------------------
// <copyright file="InboundSms.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// An inbound message as parsed from a provider webhook or read from its message log, still in plaintext.
/// </summary>
/// <param name="ProviderMessageId">The provider's identifier for the message.</param>
/// <param name="To">The receiving number, as sent by the provider.</param>
/// <param name="From">The sender: a phone number or an alphanumeric sender ID.</param>
/// <param name="Body">The message text.</param>
/// <param name="ReceivedAt">
/// When the provider received the message (UTC), when known. Polled messages carry it, so a message that arrived
/// before its number was assigned to the current vault is never delivered to that vault.
/// </param>
public sealed record InboundSms(string ProviderMessageId, string To, string From, string Body, DateTime? ReceivedAt = null);
