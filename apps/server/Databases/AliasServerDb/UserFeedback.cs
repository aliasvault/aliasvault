//-----------------------------------------------------------------------
// <copyright file="UserFeedback.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb;

using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Optional feedback a user chose to leave.
/// </summary>
[Index(nameof(Type), nameof(CreatedAt))]
public class UserFeedback
{
    /// <summary>
    /// The <see cref="Type"/> of feedback given when deleting an account.
    /// </summary>
    public const string AccountDeletionType = "account-deletion";

    /// <summary>
    /// Gets or sets the primary key.
    /// </summary>
    [Key]
    public Guid Id { get; set; }

    /// <summary>
    /// Gets or sets where the feedback was given, e.g. "account-deletion".
    /// </summary>
    [StringLength(50)]
    public required string Type { get; set; }

    /// <summary>
    /// Gets or sets the code of the answer picked from a fixed list, if any.
    /// </summary>
    [StringLength(50)]
    public string? Reason { get; set; }

    /// <summary>
    /// Gets or sets the free text comment, if any.
    /// </summary>
    [StringLength(1000)]
    public string? Comment { get; set; }

    /// <summary>
    /// Gets or sets the UTC day the feedback was given.
    /// </summary>
    public DateTime CreatedAt { get; set; }
}
