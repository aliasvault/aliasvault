import { ItemTypeColors } from '@aliasvault/models/colors';
import { FieldKey, ItemTypes, getFieldValue, isItemType, itemTypeHasWebsiteUrl } from '@aliasvault/models/vault';

import type { TranslationKey } from '@aliasvault/i18n';
import type { ItemTypeIconKey, UiIconName } from '@aliasvault/models/icons';
import type { Item, ItemType } from '@aliasvault/models/vault';

/**
 * The parts of an item that its type reads to show it.
 */
type ShownItem = Pick<Item, 'ItemType' | 'Fields'>;

/**
 * An item type as the apps list and show it.
 */
export type ItemTypeInfo = {
  type: ItemType;
  icon: UiIconName;
  /** The type's color (`#rrggbb`), for its icon tile in the list of item types to create. */
  color: string;
  /** Translation key of the type's name. */
  titleKey: TranslationKey;
  /** Translation key of the one-line explanation in the list of all types. */
  descriptionKey: TranslationKey;
  /** Whether the "+" menu in apps should list the type directly; the others only show in the list of all types behind "More". */
  primary: boolean;
  /** Whether a new item takes its name from the website the user is on. */
  autoDetectName: boolean;
  /** Whether autofill can fill items of the type, which gives them the "Show in autofill" setting. */
  supportsAutofill: boolean;
  /** Translation key of the action that creates an item of the type ("Add new login"). */
  addNewKey: TranslationKey;
  /** The second line of an item in lists and pickers. */
  subtitle: (item: ShownItem) => string;
  /** The icon of an item that shows no logo. */
  typeIcon: (item: ShownItem) => ItemTypeIconKey;
};

/**
 * The trimmed value of a field, or an empty string.
 */
const fieldText = (item: ShownItem, fieldKey: string): string => getFieldValue(item, fieldKey)?.trim() ?? '';

/**
 * The username, or the email when there is no username.
 */
const accountName = (item: ShownItem): string => fieldText(item, FieldKey.LoginUsername) || fieldText(item, FieldKey.LoginEmail);

/**
 * An identity's first and last name.
 */
const fullName = (item: ShownItem): string => [fieldText(item, FieldKey.IdentityFirstName), fieldText(item, FieldKey.IdentityLastName)].filter(Boolean).join(' ');

/**
 * A Wi-Fi item's network name.
 */
const networkName = (item: ShownItem): string => fieldText(item, FieldKey.WifiSsid);

/**
 * The last four digits of the card number behind a mask.
 */
const maskedCardNumber = (item: ShownItem): string => {
  const cardNumber = fieldText(item, FieldKey.CardNumber);
  return cardNumber.length >= 4 ? `•••• ${cardNumber.slice(-4)}` : '';
};

/**
 * No second line, for a type whose name says it all.
 */
const noSubtitle = (): string => '';

/**
 * A type icon that is the same for every item of the type.
 */
function fixedIcon(key: ItemTypeIconKey): (item: ShownItem) => ItemTypeIconKey {
  return () => key;
}

/**
 * The brand icon of a card, from the BIN prefix of its number.
 */
const cardBrandIcon = (item: ShownItem): ItemTypeIconKey => {
  const cardNumber = fieldText(item, FieldKey.CardNumber).replace(/[\s-]/g, '');
  if (!/^\d{4,}/.test(cardNumber)) {
    return 'credit-card';
  }
  if (/^4/.test(cardNumber)) {
    return 'visa';
  }
  if (/^5[1-5]/.test(cardNumber) || /^2[2-7]/.test(cardNumber)) {
    return 'mastercard';
  }
  if (/^3[47]/.test(cardNumber)) {
    return 'amex';
  }
  if (/^6(?:011|22|4[4-9]|5)/.test(cardNumber)) {
    return 'discover';
  }
  return 'credit-card';
};

/**
 * Every item type, in the order of the list of all types.
 */
const ITEM_TYPE_INFO: Record<ItemType, ItemTypeInfo> = {
  [ItemTypes.Login]: {
    type: ItemTypes.Login,
    icon: 'key',
    color: ItemTypeColors.login,
    titleKey: 'itemTypes.login.title',
    descriptionKey: 'itemTypes.login.description',
    addNewKey: 'itemTypes.login.addNew',
    primary: true,
    autoDetectName: true,
    supportsAutofill: true,
    subtitle: accountName,
    typeIcon: fixedIcon('placeholder'),
  },
  [ItemTypes.Alias]: {
    type: ItemTypes.Alias,
    icon: 'user',
    color: ItemTypeColors.alias,
    titleKey: 'itemTypes.alias.title',
    descriptionKey: 'itemTypes.alias.description',
    addNewKey: 'itemTypes.alias.addNew',
    primary: true,
    autoDetectName: true,
    supportsAutofill: true,
    subtitle: accountName,
    typeIcon: fixedIcon('alias'),
  },
  [ItemTypes.Note]: {
    type: ItemTypes.Note,
    icon: 'document-text',
    color: ItemTypeColors.note,
    titleKey: 'itemTypes.note.title',
    descriptionKey: 'itemTypes.note.description',
    addNewKey: 'itemTypes.note.addNew',
    primary: true,
    autoDetectName: false,
    supportsAutofill: false,
    subtitle: noSubtitle,
    typeIcon: fixedIcon('note'),
  },
  [ItemTypes.CreditCard]: {
    type: ItemTypes.CreditCard,
    icon: 'credit-card',
    color: ItemTypeColors.creditCard,
    titleKey: 'itemTypes.creditCard.title',
    descriptionKey: 'itemTypes.creditCard.description',
    addNewKey: 'itemTypes.creditCard.addNew',
    primary: false,
    autoDetectName: false,
    supportsAutofill: true,
    subtitle: maskedCardNumber,
    typeIcon: cardBrandIcon,
  },
  [ItemTypes.Identity]: {
    type: ItemTypes.Identity,
    icon: 'identification',
    color: ItemTypeColors.identity,
    titleKey: 'itemTypes.identity.title',
    descriptionKey: 'itemTypes.identity.description',
    addNewKey: 'itemTypes.identity.addNew',
    primary: false,
    autoDetectName: false,
    supportsAutofill: true,
    subtitle: fullName,
    typeIcon: fixedIcon('identity'),
  },
  [ItemTypes.Wifi]: {
    type: ItemTypes.Wifi,
    icon: 'wifi',
    color: ItemTypeColors.wifi,
    titleKey: 'itemTypes.wifi.title',
    descriptionKey: 'itemTypes.wifi.description',
    addNewKey: 'itemTypes.wifi.addNew',
    primary: false,
    autoDetectName: false,
    supportsAutofill: false,
    subtitle: networkName,
    typeIcon: fixedIcon('wifi'),
  },
};

/**
 * The item types that can be merged with each other, least complete first; a merged item takes the type that comes last.
 * Two types merge only when they share a group.
 */
export const ITEM_TYPE_MERGE_GROUPS: readonly (readonly ItemType[])[] = [
  [ItemTypes.Note, ItemTypes.Login, ItemTypes.Alias],
  [ItemTypes.Note, ItemTypes.CreditCard],
  [ItemTypes.Note, ItemTypes.Identity],
  [ItemTypes.Note, ItemTypes.Wifi],
];

/**
 * The item types the "+" menu lists directly.
 */
export const PRIMARY_ITEM_TYPES: readonly ItemTypeInfo[] = Object.values(ITEM_TYPE_INFO).filter(info => info.primary);

/**
 * The other item types, listed under "More" in the list of all types.
 */
export const SECONDARY_ITEM_TYPES: readonly ItemTypeInfo[] = Object.values(ITEM_TYPE_INFO).filter(info => !info.primary);

/**
 * All item types in the order every type list and dropdown shows them: the primary types first.
 */
export const ITEM_TYPES: readonly ItemTypeInfo[] = [...PRIMARY_ITEM_TYPES, ...SECONDARY_ITEM_TYPES];

/**
 * The registry entry of an item type, or undefined for a type this build does not know.
 */
export function getItemTypeInfo(type: string): ItemTypeInfo | undefined {
  return isItemType(type) ? ITEM_TYPE_INFO[type] : undefined;
}

/**
 * The translation key of an item type's name, or null for a type this build does not know.
 */
export function itemTypeTitleKey(type: string): TranslationKey | null {
  return getItemTypeInfo(type)?.titleKey ?? null;
}

/**
 * Whether an item has a type this build does not know (written by a newer client).
 */
export function isUnknownItemType(type: string): boolean {
  return !isItemType(type);
}

/**
 * The second line of an item in lists and pickers; empty for a type this build does not know.
 */
export function getItemSubtitle(item: ShownItem): string {
  return getItemTypeInfo(item.ItemType)?.subtitle(item) ?? '';
}

/**
 * The icon of an item that shows no logo; the placeholder for a type this build does not know.
 */
export function getItemTypeIcon(item: ShownItem): ItemTypeIconKey {
  return getItemTypeInfo(item.ItemType)?.typeIcon(item) ?? 'placeholder';
}

/**
 * Whether autofill can fill items of a type, and so whether they have the "Show in autofill" setting; false for a type this build does not know.
 */
export function itemTypeSupportsAutofill(type: string): boolean {
  return getItemTypeInfo(type)?.supportsAutofill ?? false;
}

/**
 * Whether an item shows its website's favicon when it has one; other items show their type icon unless the user picked a logo.
 */
export function canShowFavicon(item: Pick<Item, 'ItemType'>): boolean {
  return !isItemType(item.ItemType) || itemTypeHasWebsiteUrl(item.ItemType);
}
