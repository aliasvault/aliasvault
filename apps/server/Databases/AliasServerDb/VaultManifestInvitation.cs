//-----------------------------------------------------------------------
// <copyright file="VaultManifestInvitation.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb;

using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using AliasServerDb.Models;
using AliasVault.Shared.Models.Enums;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// An offer of access to a shared manifest, made by the owner of its group to an existing account. Accepting it also makes the invitee a member of the group.
/// </summary>
[Index(nameof(InviteeUserId), nameof(State))]
public class VaultManifestInvitation
{
    /// <summary>
    /// How long an offer of access stays open before it expires unanswered.
    /// </summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(7);

    /// <summary>
    /// Gets or sets the primary key.
    /// </summary>
    [Key]
    public Guid Id { get; set; }

    /// <summary>
    /// Gets or sets the group that owns the manifest, which the invitee joins on accepting.
    /// </summary>
    public Guid GroupId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to the group.
    /// </summary>
    [ForeignKey("GroupId")]
    public virtual Group Group { get; set; } = null!;

    /// <summary>
    /// Gets or sets the owner who sent the invitation.
    /// </summary>
    [StringLength(255)]
    public required string InviterUserId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to the inviter.
    /// </summary>
    [ForeignKey("InviterUserId")]
    public virtual AliasVaultUser Inviter { get; set; } = null!;

    /// <summary>
    /// Gets or sets the invited account.
    /// </summary>
    [StringLength(255)]
    public required string InviteeUserId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to the invitee.
    /// </summary>
    [ForeignKey("InviteeUserId")]
    public virtual AliasVaultUser Invitee { get; set; } = null!;

    /// <summary>
    /// Gets or sets the role the invitee gets on accepting.
    /// </summary>
    public GroupRole Role { get; set; } = GroupRole.Member;

    /// <summary>
    /// Gets or sets the manifest the <see cref="EncryptedVek"/> unlocks.
    /// </summary>
    public Guid VaultManifestId { get; set; }

    /// <summary>
    /// Gets or sets the shared manifest's VEK, encrypted for the invitee's public key.
    /// </summary>
    public string? EncryptedVek { get; set; }

    /// <summary>
    /// Gets or sets the shared manifest's name, encrypted for the same public key as the <see cref="EncryptedVek"/>.
    /// </summary>
    public string? EncryptedName { get; set; }

    /// <summary>
    /// Gets or sets the inviter's signature over <see cref="EncryptedName"/>, verifying under <see cref="GrantSignerPublicKey"/>.
    /// </summary>
    [StringLength(255)]
    public string? EncryptedNameSignature { get; set; }

    /// <summary>
    /// Gets or sets the invitee's account keypair (<see cref="UserGrantKey"/>) the <see cref="EncryptedVek"/> was encrypted to.
    /// </summary>
    public Guid? UserGrantKeyId { get; set; }

    /// <summary>
    /// Gets or sets the navigation property to that keypair.
    /// </summary>
    public virtual UserGrantKey? UserGrantKey { get; set; }

    /// <summary>
    /// Gets or sets the inviter's signature over the grant in <see cref="EncryptedVek"/>. Cleared with it when the invitation closes.
    /// </summary>
    [StringLength(255)]
    public string? GrantSignature { get; set; }

    /// <summary>
    /// Gets or sets the inviter's signing public key that <see cref="GrantSignature"/> verifies under.
    /// </summary>
    [StringLength(100)]
    public string? GrantSignerPublicKey { get; set; }

    /// <summary>
    /// Gets or sets the version of the manifest's VEK that this invitation was encrypted under. Used to check
    /// if this invitation is still valid for the manifest upon accepting.
    /// </summary>
    public int VaultKeyVersion { get; set; }

    /// <summary>
    /// Gets or sets the algorithm the <see cref="EncryptedVek"/> is encrypted with.
    /// </summary>
    [StringLength(30)]
    public VaultKeyAlgorithm Algorithm { get; set; } = VaultKeyAlgorithm.RsaOaepSha256;

    /// <summary>
    /// Gets or sets where the invitation stands.
    /// </summary>
    public VaultManifestInvitationState State { get; set; } = VaultManifestInvitationState.Pending;

    /// <summary>
    /// Gets or sets created timestamp.
    /// </summary>
    public DateTime CreatedAt { get; set; }

    /// <summary>
    /// Gets or sets updated timestamp.
    /// </summary>
    public DateTime UpdatedAt { get; set; }

    /// <summary>
    /// Gets or sets the time the invitation was handled/answered.
    /// </summary>
    public DateTime? RespondedAt { get; set; }

    /// <summary>
    /// Closes the offer, dropping the manifest key encrypted inside it.
    /// </summary>
    /// <param name="state">The state it ends in.</param>
    /// <param name="now">Current time.</param>
    public void Close(VaultManifestInvitationState state, DateTime now)
    {
        State = state;
        EncryptedVek = null;
        EncryptedName = null;
        EncryptedNameSignature = null;
        UserGrantKeyId = null;
        GrantSignature = null;
        GrantSignerPublicKey = null;
        RespondedAt = now;
        UpdatedAt = now;
    }
}
