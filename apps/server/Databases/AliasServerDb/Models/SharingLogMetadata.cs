//-----------------------------------------------------------------------
// <copyright file="SharingLogMetadata.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb.Models;

using System.Text.Json;
using System.Text.Json.Serialization;

/// <summary>
/// Auth log entry about a shared folder or a moved email alias.
/// </summary>
public sealed record SharingLogMetadata
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    /// <summary>
    /// Gets the manifest the event is about; for moved aliases the one that owned them before. Null when nothing owned them.
    /// </summary>
    public Guid? ManifestId { get; init; }

    /// <summary>
    /// Gets the user who owned the manifest at that moment.
    /// </summary>
    public string? OwnerUserId { get; init; }

    /// <summary>
    /// Gets the members the event is about: the one who joined or left, or everybody who was in a deleted folder.
    /// </summary>
    public List<string>? MemberUserIds { get; init; }

    /// <summary>
    /// Gets everybody else the history of a deleted folder names, as its older entries expire before this one.
    /// </summary>
    public List<string>? FormerUserIds { get; init; }

    /// <summary>
    /// Gets the email claims that moved, or that were in the folder when a member left or it was deleted.
    /// </summary>
    public List<Guid>? EmailClaimIds { get; init; }

    /// <summary>
    /// Gets the manifest that owns the email claims since.
    /// </summary>
    public Guid? TargetManifestId { get; init; }

    /// <summary>
    /// Gets the user who owns the target manifest.
    /// </summary>
    public string? TargetOwnerUserId { get; init; }

    /// <summary>
    /// Gets a value indicating whether an admin did this instead of the user the entry is logged for.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool ByAdmin { get; init; }

    /// <summary>
    /// Reads metadata from its stored form.
    /// </summary>
    /// <param name="json">The stored JSON.</param>
    /// <returns>The metadata.</returns>
    public static SharingLogMetadata FromJson(string json) => JsonSerializer.Deserialize<SharingLogMetadata>(json, JsonOptions) ?? new SharingLogMetadata();

    /// <summary>
    /// Gets the stored form.
    /// </summary>
    /// <returns>The JSON.</returns>
    public string ToJson() => JsonSerializer.Serialize(this, JsonOptions);

    /// <summary>
    /// Gets everybody the event names.
    /// </summary>
    /// <returns>The user ids.</returns>
    public IEnumerable<string> GetUserIds() => new[] { OwnerUserId, TargetOwnerUserId }.OfType<string>().Concat(MemberUserIds ?? []).Concat(FormerUserIds ?? []).Distinct();
}
