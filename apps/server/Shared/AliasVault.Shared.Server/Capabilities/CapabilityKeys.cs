//-----------------------------------------------------------------------
// <copyright file="CapabilityKeys.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Server.Capabilities;

/// <summary>
/// The capability keys this server build knows about.
/// </summary>
public static class CapabilityKeys
{
    /// <summary>
    /// Shared manifests.
    /// </summary>
    public const string FolderSharing = "folder-sharing";

    /// <summary>
    /// The most shared manifests an account can own.
    /// </summary>
    public const string FolderSharingMaxFolders = "folder-sharing-max-folders";

    /// <summary>
    /// The most other people an account can share with, counted once across all the shared manifests it owns.
    /// </summary>
    public const string FolderSharingMaxPeople = "folder-sharing-max-people";

    /// <summary>
    /// The optional feedback question on the delete account screen.
    /// </summary>
    public const string AccountDeletionFeedback = "account-deletion-feedback";

    /// <summary>
    /// Mentions that only apply to the official AliasVault server, such as the contact support link.
    /// </summary>
    public const string OfficialServer = "official-server";
}
