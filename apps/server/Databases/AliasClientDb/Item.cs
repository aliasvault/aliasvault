//-----------------------------------------------------------------------
// <copyright file="Item.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasClientDb;

using System.ComponentModel.DataAnnotations;
using AliasClientDb.Abstracts;

/// <summary>
/// Item entity. Represents a vault item that can be of various types (Login, Alias, Note, etc.).
/// </summary>
public class Item : ManifestScopedEntity
{
    /// <summary>
    /// Gets or sets the item ID.
    /// </summary>
    public Guid Id { get; set; }

    /// <summary>
    /// Gets or sets the item name.
    /// </summary>
    [StringLength(255)]
    public string? Name { get; set; }

    /// <summary>
    /// Gets or sets the item type (Login, Alias, Note, etc.).
    /// </summary>
    [Required]
    [StringLength(50)]
    public string ItemType { get; set; } = "Login";

    /// <summary>
    /// Gets or sets the logo ID foreign key.
    /// </summary>
    public Guid? LogoId { get; set; }

    /// <summary>
    /// Gets or sets the logo object.
    /// </summary>
    public virtual Logo? Logo { get; set; }

    /// <summary>
    /// Gets or sets the timestamp when this item was moved to the "Recently Deleted" folder.
    /// When null, the item is active. When set, the item is in the trash and can be restored.
    /// After a configurable retention period (default 30 days), items with DeletedAt set
    /// are permanently deleted (converted to tombstones with IsDeleted = true).
    /// </summary>
    public DateTime? DeletedAt { get; set; }

    /// <summary>
    /// Gets or sets the timestamp when this item was archived.
    /// When null, the item is active. When set, the item is hidden from the main item list and from
    /// autofill suggestions, but is otherwise untouched: it keeps its fields, attachments and email
    /// aliases, is never auto-pruned, and can be unarchived at any time.
    /// Archiving is independent of <see cref="DeletedAt"/>.
    /// </summary>
    public DateTime? ArchivedAt { get; set; }

    /// <summary>
    /// Gets or sets a value indicating whether the item is left out of client-side (native) autofill suggestions, but stays visible in the item list and search.
    /// </summary>
    public bool IsHiddenFromAutofill { get; set; }

    /// <summary>
    /// Gets or sets the folder ID foreign key.
    /// </summary>
    public Guid? FolderId { get; set; }

    /// <summary>
    /// Gets or sets the folder object.
    /// </summary>
    public virtual Folder? Folder { get; set; }

    /// <summary>
    /// Gets or sets the field value objects.
    /// </summary>
    public virtual ICollection<FieldValue> FieldValues { get; set; } = [];

    /// <summary>
    /// Gets or sets the attachment objects.
    /// </summary>
    public virtual ICollection<Attachment> Attachments { get; set; } = [];

    /// <summary>
    /// Gets or sets the TOTP code objects.
    /// </summary>
    public virtual ICollection<TotpCode> TotpCodes { get; set; } = [];

    /// <summary>
    /// Gets or sets the passkey objects.
    /// </summary>
    public virtual ICollection<Passkey> Passkeys { get; set; } = [];

    /// <summary>
    /// Gets or sets the item-tag relationships.
    /// </summary>
    public virtual ICollection<ItemTag> ItemTags { get; set; } = [];
}
