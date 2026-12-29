//-----------------------------------------------------------------------
// <copyright file="CapabilityRegistry.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.Shared.Server.Capabilities;

using System.Collections.Generic;
using System.Collections.ObjectModel;
using AliasServerDb.Models;

/// <summary>
/// All known capabilities with their default values and descriptions, used for administration and fall-back purposes.
/// </summary>
public static class CapabilityRegistry
{
    private static readonly ReadOnlyCollection<CapabilityDefinition> Definitions = new List<CapabilityDefinition>
    {
        new(
            CapabilityKeys.FolderSharing,
            CapabilityRuleKind.Entitlement,
            CapabilityValue.On,
            "Shared folders: creating a shared folder, giving other people access to it and accepting such access. Currently in beta.",
            new Version(0, 34, 0)),
        new(
            CapabilityKeys.FolderSharingMaxFolders,
            CapabilityRuleKind.Entitlement,
            "2",
            "Shared folders: the number of shared folders an account can own."),
        new(
            CapabilityKeys.FolderSharingMaxPeople,
            CapabilityRuleKind.Entitlement,
            "1",
            "Shared folders: the number of other people an account can share with, counted once across all the shared folders it owns."),
        new(
            CapabilityKeys.AccountDeletionFeedback,
            CapabilityRuleKind.Entitlement,
            CapabilityValue.Off,
            "Feedback on account deletion: an optional question on the delete account screen. Answers are stored without a reference to the account."),
        new(
            CapabilityKeys.OfficialServer,
            CapabilityRuleKind.Entitlement,
            CapabilityValue.Off,
            "Official server: links and mentions that only apply to the official AliasVault server, such as Contact support on the About screen."),
    }.AsReadOnly();

    private static readonly Dictionary<string, CapabilityDefinition> ByKey = Definitions.ToDictionary(d => d.Key, StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// Gets every capability this build knows about.
    /// </summary>
    public static IReadOnlyList<CapabilityDefinition> All => Definitions;

    /// <summary>
    /// Looks up a capability by key.
    /// </summary>
    /// <param name="key">The capability key.</param>
    /// <returns>The definition, or null when this build does not know the key.</returns>
    public static CapabilityDefinition? Find(string key) => ByKey.GetValueOrDefault(key);
}
