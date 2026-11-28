//-----------------------------------------------------------------------
// <copyright file="UserNameChangeHistory.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------
namespace AliasServerDb;

using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// A username change of an account, kept for administrators and the weekly change limit.
/// </summary>
[Index(nameof(UserId), nameof(ChangedAt), Name = "IX_UserNameChangeHistory_UserId_ChangedAt")]
[Index(nameof(OldUsername), Name = "IX_UserNameChangeHistory_OldUsername")]
public class UserNameChangeHistory
{
    /// <summary>
    /// Gets or sets the primary key.
    /// </summary>
    [Key]
    public Guid Id { get; set; }

    /// <summary>
    /// Gets or sets the id of the account that was renamed.
    /// </summary>
    [StringLength(255)]
    public required string UserId { get; set; }

    /// <summary>
    /// Gets or sets the normalized username before the change.
    /// </summary>
    [StringLength(255)]
    public required string OldUsername { get; set; }

    /// <summary>
    /// Gets or sets the normalized username after the change.
    /// </summary>
    [StringLength(255)]
    public required string NewUsername { get; set; }

    /// <summary>
    /// Gets or sets a value indicating whether an administrator made the change; those do not count towards the user's own limit.
    /// </summary>
    public bool ChangedByAdmin { get; set; }

    /// <summary>
    /// Gets or sets the UTC timestamp of the change.
    /// </summary>
    public DateTime ChangedAt { get; set; }
}
