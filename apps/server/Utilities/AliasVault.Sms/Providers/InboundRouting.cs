//-----------------------------------------------------------------------
// <copyright file="InboundRouting.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// How the provider currently routes a number's inbound messages.
/// </summary>
/// <param name="WebhookUrl">The webhook currently set on the number, or null when none is set.</param>
/// <param name="Conflict">
/// Why a webhook set on the number would be ignored, e.g. because the provider routes its messages through another
/// application; null when setting the webhook takes effect.
/// </param>
public sealed record InboundRouting(string? WebhookUrl, string? Conflict);
