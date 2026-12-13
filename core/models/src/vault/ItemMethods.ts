import type { Item, ItemField, ItemType, FieldType } from './Item';
import { FieldTypes, ItemTypes } from './Item';
import type { Credential } from './Credential';
import { FieldKey } from './FieldKey';
import { FieldCategories, SystemFieldRegistry, fieldAppliesToType, getSystemField } from './SystemFieldRegistry';

/**
 * Helper functions for working with Item model
 */

/**
 * Whether a value, such as a route param, names a known item type
 */
export function isItemType(value: string | null | undefined): value is ItemType {
  return typeof value === 'string' && (Object.values(ItemTypes) as string[]).includes(value);
}

/**
 * Whether items of a type can hold 2FA codes.
 */
export function itemTypeSupportsTotp(itemType: ItemType): boolean {
  return itemType === ItemTypes.Login || itemType === ItemTypes.Alias;
}

/**
 * Whether items of a type can hold passkeys.
 */
export function itemTypeSupportsPasskeys(itemType: ItemType): boolean {
  return itemType === ItemTypes.Login || itemType === ItemTypes.Alias;
}

/**
 * Whether items of a type have a website URL field, and so can show the website's favicon.
 */
export function itemTypeHasWebsiteUrl(itemType: ItemType): boolean {
  return fieldAppliesToType(SystemFieldRegistry[FieldKey.LoginUrl], itemType);
}

/**
 * Whether autofill offers items of a type to fill a login form: the types with a password field.
 * Generated into the Swift and Kotlin `ItemType.loginAutofill` by scripts/generate-field-keys.cjs.
 */
export function itemTypeSupportsLoginAutofill(itemType: ItemType): boolean {
  return fieldAppliesToType(SystemFieldRegistry[FieldKey.LoginPassword], itemType);
}

/**
 * Get a single field value by FieldKey
 */
export function getFieldValue(item: Pick<Item, 'Fields'>, fieldKey: string): string | undefined {
  const field = item.Fields.find(f => f.FieldKey === fieldKey);
  if (!field) {
    return undefined;
  }
  return Array.isArray(field.Value) ? field.Value[0] : field.Value;
}

/**
 * Get all values for a multi-value field
 */
export function getFieldValues(item: Item, fieldKey: string): string[] {
  const field = item.Fields.find(f => f.FieldKey === fieldKey);
  if (!field) {
    return [];
  }
  return Array.isArray(field.Value) ? field.Value : [field.Value];
}

/**
 * Check if a field exists and has a value
 */
export function hasField(item: Item, fieldKey: string): boolean {
  const value = getFieldValue(item, fieldKey);
  return value !== undefined && value !== '';
}

/**
 * Group fields by a categorization function
 */
export function groupFields(
  item: Item,
  grouper: (field: ItemField) => string
): Record<string, ItemField[]> {
  const groups: Record<string, ItemField[]> = {};

  item.Fields.forEach(field => {
    const group = grouper(field);
    if (!groups[group]) {
      groups[group] = [];
    }
    groups[group].push(field);
  });

  return groups;
}

/**
 * Group fields by the category of their system field (custom and unknown fields are Custom), each group in display order.
 */
export function groupFieldsByCategory(item: Item): Record<string, ItemField[]> {
  const groups = groupFields(item, field => (field.IsCustomField ? undefined : getSystemField(field.FieldKey)?.Category) ?? FieldCategories.Custom);

  /**
   * The display order of a field: the registry order for a system field, the stored order for a custom one.
   */
  const order = (field: ItemField): number => (field.IsCustomField ? undefined : getSystemField(field.FieldKey)?.DefaultDisplayOrder) ?? field.DisplayOrder ?? 0;
  for (const category of Object.keys(groups)) {
    groups[category].sort((a, b) => order(a) - order(b));
  }

  return groups;
}

/**
 * A run of fields under one section field; Section is null for the fields before the first section.
 */
export type FieldSectionGroup<T> = {
  Section: T | null;
  Fields: T[];
};

/**
 * A run of custom fields under one section field; Section is null for the fields before the first section.
 */
export type CustomFieldSection = FieldSectionGroup<ItemField>;

/**
 * Whether a custom field is a section header rather than a field with a value.
 */
export function isSectionField(field: Pick<ItemField, 'FieldType'>): boolean {
  return field.FieldType === FieldTypes.Section;
}

/**
 * The field types a user can pick for a custom field, in picker order.
 */
export const CUSTOM_FIELD_TYPES: readonly FieldType[] = [FieldTypes.Text, FieldTypes.TextArea, FieldTypes.Password, FieldTypes.Hidden, FieldTypes.Date, FieldTypes.Checkbox];

/** Legacy custom field types that are now shown and saved as Text. */
const RETIRED_CUSTOM_FIELD_TYPES: readonly string[] = [
  'Email', // Field type was available in versions <= 0.32.0.
  'Number', // Field type was available in versions <= 0.32.0.
  'Phone', // Field type was available in versions <= 0.32.0.
  'URL', // Field type was available in versions <= 0.32.0.
];

/**
 * The type a custom field is shown and saved as: a retired type becomes Text, a type this build does not know is kept as-is.
 */
export function customFieldType(fieldType: string | null | undefined): FieldType {
  return !fieldType || RETIRED_CUSTOM_FIELD_TYPES.includes(fieldType) ? FieldTypes.Text : fieldType as FieldType;
}

/*
 * Section membership is positional: a field belongs to the nearest section field above it in display order, and the
 * fields above the first section belong to none. groupBySection is the one place that defines this; every app groups
 * custom fields through it, so a reorder is all it takes to move a field into another section.
 */

/**
 * Group fields, already in display order, under the section field that precedes them. The first group holds the fields
 * above the first section (Section null) and is always present, even when empty.
 */
export function groupBySection<T>(fields: readonly T[], isSection: (field: T) => boolean): FieldSectionGroup<T>[] {
  const groups: FieldSectionGroup<T>[] = [{ Section: null, Fields: [] }];
  for (const field of fields) {
    if (isSection(field)) {
      groups.push({ Section: field, Fields: [] });
    } else {
      groups[groups.length - 1].Fields.push(field);
    }
  }
  return groups;
}

/**
 * Group an item's custom fields, in display order, under the section field that precedes them.
 */
export function groupCustomFieldsBySection(item: Pick<Item, 'Fields'>): CustomFieldSection[] {
  const customFields = item.Fields.filter(field => field.IsCustomField).sort((a, b) => (a.DisplayOrder ?? 0) - (b.DisplayOrder ?? 0));
  const sections = groupBySection(customFields, isSectionField);
  return sections[0].Fields.length === 0 ? sections.slice(1) : sections;
}

/**
 * The value a checked checkbox field stores; an unchecked one stores an empty value.
 */
export const CHECKBOX_CHECKED_VALUE = 'true';

/**
 * Whether the value of a checkbox field is checked.
 */
export function isCheckboxChecked(value: string | null | undefined): boolean {
  return value?.trim().toLowerCase() === CHECKBOX_CHECKED_VALUE;
}

/**
 * The custom field groups an item page shows: fields without a value (or unchecked checkboxes) are left out, and so are groups left empty.
 */
export function groupFilledCustomFieldsBySection(item: Pick<Item, 'Fields'>): CustomFieldSection[] {
  /**
   * Whether a field holds a non-blank value, or is a checked checkbox.
   */
  const isFilled = (field: ItemField): boolean => (Array.isArray(field.Value) ? field.Value : [field.Value]).some(value => typeof value === 'string' && (field.FieldType === FieldTypes.Checkbox ? isCheckboxChecked(value) : value.trim().length > 0));
  return groupCustomFieldsBySection(item).map(group => ({ ...group, Fields: group.Fields.filter(isFilled) })).filter(group => group.Fields.length > 0);
}

/**
 * Convert new Item model to legacy Credential model for backward compatibility.
 * @deprecated Use Item model directly. This is a temporary compatibility layer.
 */
export function itemToCredential(item: Item): Credential {
  return {
    Id: item.Id,
    Username: getFieldValue(item, FieldKey.LoginUsername),
    Password: getFieldValue(item, FieldKey.LoginPassword) || '',
    ServiceName: item.Name || '',
    ServiceUrl: getFieldValue(item, FieldKey.LoginUrl),
    Logo: item.Logo,
    Notes: getFieldValue(item, FieldKey.NotesContent),
    Alias: {
      FirstName: getFieldValue(item, FieldKey.AliasFirstName),
      LastName: getFieldValue(item, FieldKey.AliasLastName),
      BirthDate: getFieldValue(item, FieldKey.AliasBirthdate) || '',
      Gender: getFieldValue(item, FieldKey.AliasGender),
      Email: getFieldValue(item, FieldKey.LoginEmail)
    },
    HasPasskey: item.HasPasskey,
    HasAttachment: item.HasAttachment
  };
}

/**
 * Options for creating a system field.
 * Only `value` is required; metadata is derived from SystemFieldRegistry.
 */
export type CreateSystemFieldOptions = {
  /** The value for the field (string or string[] for multi-value) */
  value: string | string[];
  /** Override display order (optional, defaults from registry) */
  displayOrder?: number;
  /** Override label (optional, normally derived from FieldKey for translation) */
  label?: string;
};

/**
 * Options for creating a custom field.
 */
export type CreateCustomFieldOptions = {
  /** Unique identifier for the custom field (UUID) */
  fieldKey: string;
  /** Display label for the field */
  label: string;
  /** The value for the field */
  value: string | string[];
  /** Field type for rendering */
  fieldType?: FieldType;
  /** Whether the field is hidden/masked */
  isHidden?: boolean;
  /** Display order */
  displayOrder?: number;
  /** Whether to track history (defaults to false for custom fields) */
  enableHistory?: boolean;
};

/**
 * Create a system field (ItemField) by FieldKey with metadata derived from SystemFieldRegistry.
 *
 * @param fieldKey - The system field key (e.g., 'login.username', FieldKey.LoginPassword)
 * @param options - Field creation options (value required, displayOrder optional)
 * @returns ItemField with proper metadata from SystemFieldRegistry
 * @throws Error if fieldKey is not found in SystemFieldRegistry
 */
export function createSystemField(fieldKey: string, options: CreateSystemFieldOptions): ItemField {
  const systemField = getSystemField(fieldKey);
  if (!systemField) {
    throw new Error(`Unknown system field: ${fieldKey}. Use createCustomField for custom fields.`);
  }

  return {
    FieldKey: fieldKey,
    Label: options.label ?? fieldKey, // UI layer translates via fieldLabels.*
    FieldType: systemField.FieldType,
    Value: options.value,
    IsHidden: systemField.IsHidden,
    DisplayOrder: options.displayOrder ?? systemField.DefaultDisplayOrder,
    IsCustomField: false,
    EnableHistory: systemField.EnableHistory,
  };
}

/**
 * Create a custom field (ItemField) with sensible defaults.
 *
 * @param options - Custom field options
 * @returns ItemField configured as a custom field
 */
export function createCustomField(options: CreateCustomFieldOptions): ItemField {
  return {
    FieldKey: options.fieldKey,
    Label: options.label,
    FieldType: options.fieldType ?? FieldTypes.Text,
    Value: options.value,
    IsHidden: options.isHidden ?? false,
    DisplayOrder: options.displayOrder ?? 0,
    IsCustomField: true,
    EnableHistory: options.enableHistory ?? false, // Custom fields don't track history by default
  };
}
