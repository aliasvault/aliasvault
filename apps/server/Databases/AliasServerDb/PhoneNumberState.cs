//-----------------------------------------------------------------------
// <copyright file="PhoneNumberState.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb;

/// <summary>
/// Where a phone number in the provider pool stands.
/// </summary>
public enum PhoneNumberState
{
    /// <summary>
    /// The number is in the pool and not assigned to anyone. Incoming messages are not accepted.
    /// </summary>
    Available = 0,

    /// <summary>
    /// The number is assigned to a vault: incoming messages are encrypted for that vault's delivery key.
    /// </summary>
    Assigned = 1,

    /// <summary>
    /// The admin took the number out of service. Incoming messages are not accepted and it is not handed out.
    /// </summary>
    Disabled = 2,
}
