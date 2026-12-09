//-----------------------------------------------------------------------
// <copyright file="SmsDeliveryMode.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

/// <summary>
/// How inbound messages get from the provider to this server.
/// </summary>
public enum SmsDeliveryMode
{
    /// <summary>
    /// The provider calls this server's public webhook for every message. Needs a server the provider can reach.
    /// </summary>
    Push,

    /// <summary>
    /// This server polls the provider's message log on a timer. Works behind a firewall, with no public URL.
    /// </summary>
    Pull,
}
