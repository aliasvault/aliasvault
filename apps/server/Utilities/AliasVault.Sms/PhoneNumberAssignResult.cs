//-----------------------------------------------------------------------
// <copyright file="PhoneNumberAssignResult.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Sms;

/// <summary>
/// The outcome of assigning a phone number to a user.
/// </summary>
public enum PhoneNumberAssignResult
{
    /// <summary>
    /// The number is assigned to the vault (or already was).
    /// </summary>
    Assigned,

    /// <summary>
    /// No number with that id exists.
    /// </summary>
    NumberNotFound,

    /// <summary>
    /// The number is assigned to another vault or disabled.
    /// </summary>
    NumberNotAvailable,

    /// <summary>
    /// The user, or their personal vault, does not exist.
    /// </summary>
    UserNotFound,

    /// <summary>
    /// The vault does not exist.
    /// </summary>
    VaultNotFound,

    /// <summary>
    /// The number belongs to a provider other than the configured one, or has no provider identifier.
    /// </summary>
    ProviderMismatch,

    /// <summary>
    /// The provider routes the number's messages through another application, so a webhook set on the number would
    /// be ignored. The number stays available.
    /// </summary>
    RoutedElsewhere,

    /// <summary>
    /// No SMS provider is connected, so the number's webhook cannot be set.
    /// </summary>
    NotConnected,
}
