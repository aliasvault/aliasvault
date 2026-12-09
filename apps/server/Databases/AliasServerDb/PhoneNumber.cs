//-----------------------------------------------------------------------
// <copyright file="PhoneNumber.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb;

using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// A phone number provisioned at an SMS provider by the admin. Numbers sit in a pool until they are assigned to a
/// vault; incoming messages are then encrypted for that vault, the same way email is for an email claim.
/// </summary>
[Index(nameof(Number), IsUnique = true)]
public class PhoneNumber
{
    /// <summary>
    /// Gets or sets the ID.
    /// </summary>
    [Key]
    public Guid Id { get; set; }

    /// <summary>
    /// Gets or sets the number in E.164 format, e.g. +15551234567.
    /// </summary>
    [StringLength(20)]
    public string Number { get; set; } = null!;

    /// <summary>
    /// Gets or sets the name of the provider the number is provisioned at, e.g. "twilio".
    /// </summary>
    [StringLength(30)]
    public string Provider { get; set; } = null!;

    /// <summary>
    /// Gets or sets the provider's own identifier for the number (for Twilio the PN... SID), used to configure its webhook.
    /// </summary>
    [StringLength(100)]
    public string? ProviderNumberId { get; set; }

    /// <summary>
    /// Gets or sets the state of the number.
    /// </summary>
    public PhoneNumberState State { get; set; } = PhoneNumberState.Available;

    /// <summary>
    /// Gets or sets the vault the number is assigned to. Null while the number is in the pool, or once the vault was deleted.
    /// </summary>
    public Guid? VaultManifestId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to the vault the number is assigned to.
    /// </summary>
    [ForeignKey("VaultManifestId")]
    public virtual VaultManifest? VaultManifest { get; set; }

    /// <summary>
    /// Gets or sets when the number was assigned to its current vault.
    /// </summary>
    public DateTime? AssignedAt { get; set; }

    /// <summary>
    /// Gets or sets created timestamp.
    /// </summary>
    public DateTime CreatedAt { get; set; }

    /// <summary>
    /// Gets or sets updated timestamp.
    /// </summary>
    public DateTime UpdatedAt { get; set; }
}
