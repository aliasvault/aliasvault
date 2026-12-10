import { COUNTRY_CODES } from '../identity/Country';
import { Gender } from '../identity/Gender';

import type { FieldType, ItemType } from './Item';

/**
 * Per-item-type configuration for a system field.
 * Allows specifying different behavior for each item type the field applies to.
 */
export type ItemTypeFieldConfig = {
  /** Whether this field is shown by default in create mode (vs. hidden behind an "add" button) */
  ShowByDefault: boolean;
  /** Whether an optional field that is used often gets its own "+ Label" button in its section header, instead of a row in the section's "+" menu. */
  Highlighted?: boolean;
};

/**
 * Field categories for grouping in UI.
 * Single source of truth - the type is derived from this constant.
 */
export const FieldCategories = {
  Primary: 'Primary',
  Login: 'Login',
  Alias: 'Alias',
  Card: 'Card',
  Personal: 'Personal',
  Contact: 'Contact',
  Address: 'Address',
  Wifi: 'Wifi',
  Custom: 'Custom',
  Notes: 'Notes',
  Metadata: 'Metadata',
} as const;

/**
 * Field category type derived from FieldCategories constant
 */
export type FieldCategory = typeof FieldCategories[keyof typeof FieldCategories];

/**
 * A fixed value of a field with options, and the translation key of its label; without one the value is its own label.
 */
export type FieldOption = {
  Value: string;
  LabelKey?: string;
};

/**
 * System field definition with metadata.
 * System fields are predefined fields with immutable keys like 'login.username'.
 * Their metadata (type, etc.) is defined here in code, not in the database.
 */
export type SystemFieldDefinition = {
  /** Unique system field key (e.g., 'login.username') */
  FieldKey: string;
  /** Translation key of the label; fields that show the same label share one generic key (e.g., 'fieldLabels.firstName'). */
  LabelKey: `fieldLabels.${string}`;
  /** Field type for rendering/validation */
  FieldType: FieldType;
  /** Whether field is hidden/masked by default */
  IsHidden: boolean;
  /** Whether field supports multiple values */
  IsMultiValue: boolean;
  /**
   * Item types this field applies to, with per-type configuration.
   * Key is ItemType, value is the configuration for that type.
   */
  ApplicableToTypes: Partial<Record<ItemType, ItemTypeFieldConfig>>;
  /** Whether to track field value history */
  EnableHistory: boolean;
  /** Category which determines where the field is shown in UI (in which group/section). */
  Category: FieldCategory;
  /** Default display order within category (lower = first) */
  DefaultDisplayOrder: number;
  /** The fixed values of the field, offered as a dropdown in this order; the field can also stay empty. */
  Options?: readonly FieldOption[];
};

/**
 * The gender options; their values are what generated aliases store and what autofill matches on.
 */
const GENDER_OPTIONS: readonly FieldOption[] = [
  { Value: Gender.Female, LabelKey: 'settings.identityGeneratorSettings.genderOptions.female' },
  { Value: Gender.Male, LabelKey: 'settings.identityGeneratorSettings.genderOptions.male' },
  { Value: Gender.Other, LabelKey: 'settings.identityGeneratorSettings.genderOptions.other' },
];

/**
 * The months of a card expiry date, written as on the card.
 */
const CARD_EXPIRY_MONTH_OPTIONS: readonly FieldOption[] = Array.from({ length: 12 }, (_, i) => ({ Value: String(i + 1).padStart(2, '0') }));

/**
 * The years of a card expiry date: from five years back, for expired cards, to ten years ahead.
 */
const CARD_EXPIRY_YEAR_OPTIONS: readonly FieldOption[] = Array.from({ length: 16 }, (_, i) => ({ Value: String(new Date().getFullYear() - 5 + i) }));

/**
 * The countries of an identity, stored as their ISO code; core/client labels them with the country name.
 */
const COUNTRY_OPTIONS: readonly FieldOption[] = COUNTRY_CODES.map(code => ({ Value: code }));

/**
 * Registry of all system-defined fields.
 * These fields are immutable and their metadata is defined in code.
 * DO NOT modify these definitions without careful consideration of backwards compatibility.
 *
 * Item Types:
 * - Login: Username/password credentials (alias fields optional)
 * - Alias: Login with pre-filled alias identity fields shown by default
 * - CreditCard: Payment card information
 * - Identity: A real person's name, contact details and address
 * - Wifi: A Wi-Fi network name, password and whether the network is hidden
 */
export const SystemFieldRegistry: Record<string, SystemFieldDefinition> = {
  /* =================== LOGIN FIELDS =================== */
  'login.email': {
    FieldKey: 'login.email',
    LabelKey: 'fieldLabels.email',
    FieldType: 'Email',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Login: { ShowByDefault: false },
      Alias: { ShowByDefault: true }
    },
    EnableHistory: true,
    Category: FieldCategories.Login,
    DefaultDisplayOrder: 10
  },
  'login.username': {
    FieldKey: 'login.username',
    LabelKey: 'fieldLabels.username',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Login: { ShowByDefault: true },
      Alias: { ShowByDefault: true }
    },
    EnableHistory: true,
    Category: FieldCategories.Login,
    DefaultDisplayOrder: 15
  },
  'login.password': {
    FieldKey: 'login.password',
    LabelKey: 'fieldLabels.password',
    FieldType: 'Password',
    IsHidden: true,
    IsMultiValue: false,
    ApplicableToTypes: {
      Login: { ShowByDefault: true },
      Alias: { ShowByDefault: true }
    },
    EnableHistory: true,
    Category: FieldCategories.Login,
    DefaultDisplayOrder: 20
  },
  'login.url': {
    FieldKey: 'login.url',
    LabelKey: 'fieldLabels.websiteUrl',
    FieldType: 'URL',
    IsHidden: false,
    IsMultiValue: true,
    ApplicableToTypes: {
      Login: { ShowByDefault: true },
      Alias: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Primary,
    DefaultDisplayOrder: 5
  },

  /* =================== ALIAS FIELDS =================== */
  'alias.first_name': {
    FieldKey: 'alias.first_name',
    LabelKey: 'fieldLabels.firstName',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Alias: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Alias,
    DefaultDisplayOrder: 20
  },
  'alias.last_name': {
    FieldKey: 'alias.last_name',
    LabelKey: 'fieldLabels.lastName',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Alias: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Alias,
    DefaultDisplayOrder: 30
  },
  'alias.gender': {
    FieldKey: 'alias.gender',
    LabelKey: 'fieldLabels.gender',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Alias: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Alias,
    DefaultDisplayOrder: 50,
    Options: GENDER_OPTIONS
  },
  'alias.birthdate': {
    FieldKey: 'alias.birthdate',
    LabelKey: 'fieldLabels.birthDate',
    FieldType: 'Date',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Alias: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Alias,
    DefaultDisplayOrder: 60
  },

  /* =================== CREDIT CARD FIELDS =================== */
  'card.cardholder_name': {
    FieldKey: 'card.cardholder_name',
    LabelKey: 'fieldLabels.cardholderName',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      CreditCard: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Card,
    DefaultDisplayOrder: 10
  },
  'card.number': {
    FieldKey: 'card.number',
    LabelKey: 'fieldLabels.cardNumber',
    FieldType: 'Hidden',
    IsHidden: true,
    IsMultiValue: false,
    ApplicableToTypes: {
      CreditCard: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Card,
    DefaultDisplayOrder: 20
  },
  'card.expiry_month': {
    FieldKey: 'card.expiry_month',
    LabelKey: 'fieldLabels.expiryMonth',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      CreditCard: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Card,
    DefaultDisplayOrder: 30,
    Options: CARD_EXPIRY_MONTH_OPTIONS
  },
  'card.expiry_year': {
    FieldKey: 'card.expiry_year',
    LabelKey: 'fieldLabels.expiryYear',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      CreditCard: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Card,
    DefaultDisplayOrder: 40,
    Options: CARD_EXPIRY_YEAR_OPTIONS
  },
  'card.cvv': {
    FieldKey: 'card.cvv',
    LabelKey: 'fieldLabels.cvv',
    FieldType: 'Hidden',
    IsHidden: true,
    IsMultiValue: false,
    ApplicableToTypes: {
      CreditCard: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Card,
    DefaultDisplayOrder: 50
  },
  'card.pin': {
    FieldKey: 'card.pin',
    LabelKey: 'fieldLabels.pin',
    FieldType: 'Hidden',
    IsHidden: true,
    IsMultiValue: false,
    ApplicableToTypes: {
      CreditCard: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Card,
    DefaultDisplayOrder: 60
  },

  /* =================== IDENTITY FIELDS =================== */
  'identity.first_name': {
    FieldKey: 'identity.first_name',
    LabelKey: 'fieldLabels.firstName',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Personal,
    DefaultDisplayOrder: 10
  },
  'identity.middle_name': {
    FieldKey: 'identity.middle_name',
    LabelKey: 'fieldLabels.middleName',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: false }
    },
    EnableHistory: false,
    Category: FieldCategories.Personal,
    DefaultDisplayOrder: 15
  },
  'identity.last_name': {
    FieldKey: 'identity.last_name',
    LabelKey: 'fieldLabels.lastName',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Personal,
    DefaultDisplayOrder: 20
  },
  'identity.birthdate': {
    FieldKey: 'identity.birthdate',
    LabelKey: 'fieldLabels.birthDate',
    FieldType: 'Date',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Personal,
    DefaultDisplayOrder: 25
  },
  'identity.gender': {
    FieldKey: 'identity.gender',
    LabelKey: 'fieldLabels.gender',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Personal,
    DefaultDisplayOrder: 30,
    Options: GENDER_OPTIONS
  },
  'identity.company': {
    FieldKey: 'identity.company',
    LabelKey: 'fieldLabels.company',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: false }
    },
    EnableHistory: false,
    Category: FieldCategories.Personal,
    DefaultDisplayOrder: 35
  },
  'identity.email': {
    FieldKey: 'identity.email',
    LabelKey: 'fieldLabels.email',
    FieldType: 'Email',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Contact,
    DefaultDisplayOrder: 40
  },
  'identity.phone': {
    FieldKey: 'identity.phone',
    LabelKey: 'fieldLabels.phone',
    FieldType: 'Phone',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Contact,
    DefaultDisplayOrder: 45
  },
  'identity.address_line1': {
    FieldKey: 'identity.address_line1',
    LabelKey: 'fieldLabels.streetAddress',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Address,
    DefaultDisplayOrder: 50
  },
  'identity.address_line2': {
    FieldKey: 'identity.address_line2',
    LabelKey: 'fieldLabels.addressLine2',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: false }
    },
    EnableHistory: false,
    Category: FieldCategories.Address,
    DefaultDisplayOrder: 55
  },
  'identity.postal_code': {
    FieldKey: 'identity.postal_code',
    LabelKey: 'fieldLabels.postalCode',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Address,
    DefaultDisplayOrder: 60
  },
  'identity.city': {
    FieldKey: 'identity.city',
    LabelKey: 'fieldLabels.city',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Address,
    DefaultDisplayOrder: 65
  },
  'identity.state': {
    FieldKey: 'identity.state',
    LabelKey: 'fieldLabels.state',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Address,
    DefaultDisplayOrder: 70
  },
  'identity.country': {
    FieldKey: 'identity.country',
    LabelKey: 'fieldLabels.country',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Identity: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Address,
    DefaultDisplayOrder: 75,
    Options: COUNTRY_OPTIONS
  },

  /* =================== WI-FI FIELDS =================== */
  'wifi.ssid': {
    FieldKey: 'wifi.ssid',
    LabelKey: 'fieldLabels.networkName',
    FieldType: 'Text',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Wifi: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Wifi,
    DefaultDisplayOrder: 10
  },
  'wifi.password': {
    FieldKey: 'wifi.password',
    LabelKey: 'fieldLabels.password',
    FieldType: 'Hidden',
    IsHidden: true,
    IsMultiValue: false,
    ApplicableToTypes: {
      Wifi: { ShowByDefault: true }
    },
    EnableHistory: true,
    Category: FieldCategories.Wifi,
    DefaultDisplayOrder: 20
  },
  'wifi.hidden': {
    FieldKey: 'wifi.hidden',
    LabelKey: 'fieldLabels.hiddenNetwork',
    FieldType: 'Checkbox',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Wifi: { ShowByDefault: true }
    },
    EnableHistory: false,
    Category: FieldCategories.Wifi,
    DefaultDisplayOrder: 30
  },

  /* =================== NOTES FIELDS =================== */
  'notes.content': {
    FieldKey: 'notes.content',
    LabelKey: 'fieldLabels.notes',
    FieldType: 'TextArea',
    IsHidden: false,
    IsMultiValue: false,
    ApplicableToTypes: {
      Login: { ShowByDefault: false },
      Alias: { ShowByDefault: false },
      CreditCard: { ShowByDefault: false },
      Note: { ShowByDefault: false },
      Identity: { ShowByDefault: false },
      Wifi: { ShowByDefault: false }
    },
    EnableHistory: false,
    Category: FieldCategories.Notes,
    DefaultDisplayOrder: 100
  }
};

/**
 * Get system field definition by key.
 * Returns undefined if the field key is not a system field.
 */
export function getSystemField(fieldKey: string): SystemFieldDefinition | undefined {
  return SystemFieldRegistry[fieldKey];
}

/**
 * Check if a field key represents a system field.
 */
export function isSystemField(fieldKey: string): boolean {
  return fieldKey in SystemFieldRegistry;
}

/**
 * Check if a field applies to a specific item type.
 */
export function fieldAppliesToType(field: SystemFieldDefinition, itemType: ItemType): boolean {
  return itemType in field.ApplicableToTypes;
}

/**
 * Get the per-type configuration for a field and item type.
 * Returns undefined if the field doesn't apply to that item type.
 */
export function getFieldConfigForType(field: SystemFieldDefinition, itemType: ItemType): ItemTypeFieldConfig | undefined {
  return field.ApplicableToTypes[itemType];
}

/**
 * Check if a field should be shown by default for a specific item type.
 * Returns false if the field doesn't apply to that item type.
 */
export function isFieldShownByDefault(field: SystemFieldDefinition, itemType: ItemType): boolean {
  const config = field.ApplicableToTypes[itemType];
  return config?.ShowByDefault ?? false;
}

/**
 * Get all system fields applicable to a specific item type.
 * Results are sorted by DefaultDisplayOrder.
 */
export function getSystemFieldsForItemType(itemType: ItemType): SystemFieldDefinition[] {
  return Object.values(SystemFieldRegistry)
    .filter(field => fieldAppliesToType(field, itemType))
    .sort((a, b) => a.DefaultDisplayOrder - b.DefaultDisplayOrder);
}

/**
 * Get system fields that should be shown by default for a specific item type.
 * Results are sorted by DefaultDisplayOrder.
 */
export function getDefaultFieldsForItemType(itemType: ItemType): SystemFieldDefinition[] {
  return Object.values(SystemFieldRegistry)
    .filter(field => isFieldShownByDefault(field, itemType))
    .sort((a, b) => a.DefaultDisplayOrder - b.DefaultDisplayOrder);
}

/**
 * Whether an optional field gets its own "+ Label" button in its section header for a specific item type.
 */
export function isFieldHighlighted(field: SystemFieldDefinition, itemType: ItemType): boolean {
  return field.ApplicableToTypes[itemType]?.Highlighted ?? false;
}

/**
 * Get system fields that are NOT shown by default for a specific item type.
 * Results are sorted by DefaultDisplayOrder.
 */
export function getOptionalFieldsForItemType(itemType: ItemType): SystemFieldDefinition[] {
  return Object.values(SystemFieldRegistry)
    .filter(field => fieldAppliesToType(field, itemType) && !isFieldShownByDefault(field, itemType))
    .sort((a, b) => a.DefaultDisplayOrder - b.DefaultDisplayOrder);
}

/**
 * Whether an optional field forms a section of its own on the item form, instead of joining the section of its category.
 */
function isStandaloneField(field: SystemFieldDefinition): boolean {
  return field.Category === FieldCategories.Notes || field.Category === FieldCategories.Primary;
}

/**
 * Get the optional fields of a type that the item form's add-field menu offers.
 */
export function getMenuOptionalFields(itemType: ItemType): SystemFieldDefinition[] {
  return getOptionalFieldsForItemType(itemType).filter(isStandaloneField);
}

/**
 * Get the optional fields of a type that the item form adds from the header of the given section, with a "+ Label" button when highlighted and from the section's "+" menu otherwise.
 */
export function getSectionOptionalFields(itemType: ItemType, category: string): SystemFieldDefinition[] {
  return getOptionalFieldsForItemType(itemType).filter(field => field.Category === category && !isStandaloneField(field));
}

/**
 * The translation key of a system field's label (a missing key for an unknown field, so the caller's `defaultValue` applies).
 */
export function getFieldLabelKey(fieldKey: string): `fieldLabels.${string}` {
  return getSystemField(fieldKey)?.LabelKey ?? `fieldLabels.${fieldKey}`;
}

/**
 * Get all system field keys.
 */
export function getAllSystemFieldKeys(): string[] {
  return Object.keys(SystemFieldRegistry);
}

/**
 * Check if a field key matches a known system field prefix.
 * This is useful for validation even before a specific field is registered.
 */
export function isSystemFieldPrefix(fieldKey: string): boolean {
  return fieldKey.startsWith('login.') ||
         fieldKey.startsWith('alias.') ||
         fieldKey.startsWith('card.') ||
         fieldKey.startsWith('identity.') ||
         fieldKey.startsWith('wifi.') ||
         fieldKey.startsWith('notes.');
}
