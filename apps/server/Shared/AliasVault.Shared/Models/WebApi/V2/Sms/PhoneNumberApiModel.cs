//-----------------------------------------------------------------------
// <copyright file="PhoneNumberApiModel.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Models.WebApi.V2.Sms;

/// <summary>
/// A phone number assigned to the caller.
/// </summary>
public class PhoneNumberApiModel
{
    /// <summary>
    /// Gets or sets the ID.
    /// </summary>
    public Guid Id { get; set; }

    /// <summary>
    /// Gets or sets the number in E.164 format.
    /// </summary>
    public string Number { get; set; } = string.Empty;

    /// <summary>
    /// Gets or sets when the number was assigned to the caller.
    /// </summary>
    public DateTime? AssignedAt { get; set; }

    /// <summary>
    /// Gets or sets the vault the number is assigned to, which its messages are encrypted for.
    /// </summary>
    public Guid VaultManifestId { get; set; }

    /// <summary>
    /// Gets or sets a value indicating whether the number belongs to a shared vault, so every member receives its messages.
    /// </summary>
    public bool IsShared { get; set; }
}
