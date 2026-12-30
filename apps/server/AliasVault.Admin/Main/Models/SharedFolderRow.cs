//-----------------------------------------------------------------------
// <copyright file="SharedFolderRow.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Admin.Main.Models;

/// <summary>
/// A shared folder with its owner and what it holds. All of it counts towards the owner.
/// </summary>
public sealed class SharedFolderRow
{
    /// <summary>
    /// Gets the id of the shared manifest.
    /// </summary>
    public Guid ManifestId { get; init; }

    /// <summary>
    /// Gets or sets the name the admin shows, as the real one is encrypted. Filled by <see cref="Services.SharedFolderQueries.ToNamedListAsync"/>.
    /// </summary>
    public string? Name { get; set; }

    /// <summary>
    /// Gets the group that owns the shared manifest.
    /// </summary>
    public Guid GroupId { get; init; }

    /// <summary>
    /// Gets the owner, or null when the folder has none anymore.
    /// </summary>
    public UserDisplay? Owner { get; init; }

    /// <summary>
    /// Gets the number of people in the folder besides the owner.
    /// </summary>
    public int MemberCount { get; init; }

    /// <summary>
    /// Gets the number of invitations that can still be accepted.
    /// </summary>
    public int OpenInvitationCount { get; init; }

    /// <summary>
    /// Gets the number of credentials in the current revision.
    /// </summary>
    public int CredentialCount { get; init; }

    /// <summary>
    /// Gets the number of email aliases the folder still carries.
    /// </summary>
    public int AliasCount { get; init; }

    /// <summary>
    /// Gets the kilobytes the folder occupies on the server, all revisions included.
    /// </summary>
    public long StorageKb { get; init; }

    /// <summary>
    /// Gets the time the folder was created.
    /// </summary>
    public DateTime CreatedAt { get; init; }

    /// <summary>
    /// Gets the time of the last change.
    /// </summary>
    public DateTime UpdatedAt { get; init; }

    /// <summary>
    /// Gets the username of whoever made the last change, or null when it was not recorded.
    /// </summary>
    public string? UpdatedBy { get; init; }
}
