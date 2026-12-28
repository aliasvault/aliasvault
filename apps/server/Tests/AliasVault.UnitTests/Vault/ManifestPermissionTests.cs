//-----------------------------------------------------------------------
// <copyright file="ManifestPermissionTests.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasVault.UnitTests.Vault;

using System.Text.Json;
using AliasServerDb.Models;
using AliasVault.Api.Helpers;

/// <summary>
/// Tests for what a group role allows on a shared manifest.
/// </summary>
public class ManifestPermissionTests
{
    /// <summary>
    /// Each role is served with its own permissions, as the tokens the clients read.
    /// </summary>
    /// <param name="role">The role.</param>
    /// <param name="expected">The permissions as JSON.</param>
    [TestCase(GroupRole.Owner, "[\"administer\",\"export\"]")]
    [TestCase(GroupRole.Member, "[]")]
    public void RoleIsServedAsPermissionTokens(GroupRole role, string expected)
    {
        Assert.That(JsonSerializer.Serialize(GroupHelper.GetManifestPermissions(role)), Is.EqualTo(expected));
    }
}
