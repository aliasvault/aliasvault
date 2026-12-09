//-----------------------------------------------------------------------
// <copyright file="SmsWebhookRequest.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms.Providers;

/// <summary>
/// A raw webhook request, independent of the web framework so providers can be unit tested.
/// </summary>
/// <param name="SignedUrl">The public URL the provider called, exactly as registered; signatures cover it.</param>
/// <param name="ContentType">The request content type.</param>
/// <param name="Body">The raw request body.</param>
/// <param name="Headers">The request headers, looked up case-insensitively.</param>
public sealed record SmsWebhookRequest(string SignedUrl, string? ContentType, string Body, IReadOnlyDictionary<string, string> Headers);
