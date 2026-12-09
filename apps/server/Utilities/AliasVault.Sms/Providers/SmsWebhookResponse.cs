//-----------------------------------------------------------------------
// <copyright file="SmsWebhookResponse.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// The response body a provider expects from a webhook.
/// </summary>
/// <param name="ContentType">The response content type.</param>
/// <param name="Body">The response body.</param>
public sealed record SmsWebhookResponse(string ContentType, string Body);
