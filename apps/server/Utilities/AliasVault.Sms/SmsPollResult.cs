//-----------------------------------------------------------------------
// <copyright file="SmsPollResult.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

/// <summary>
/// The outcome of one SMS poll.
/// </summary>
/// <param name="IsActive">True when a provider is connected in pull mode and was polled.</param>
/// <param name="Interval">The configured time until the next poll.</param>
/// <param name="Stored">The number of new messages stored.</param>
public sealed record SmsPollResult(bool IsActive, TimeSpan Interval, int Stored);
