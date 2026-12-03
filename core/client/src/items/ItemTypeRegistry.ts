import { ItemTypes, isItemType } from '@aliasvault/models/vault';

import type { TranslationKey } from '@aliasvault/i18n';
import type { UiIconName } from '@aliasvault/models/icons';
import type { ItemType } from '@aliasvault/models/vault';

/**
 * An item type as the apps list it.
 */
export type ItemTypeInfo = {
  type: ItemType;
  icon: UiIconName;
  /** Translation key of the type's name. */
  titleKey: TranslationKey;
  /** Translation key of the one-line explanation in the list of all types. */
  descriptionKey: TranslationKey;
  /** Whether the "+" menu in apps should list the type directly; the others only show in the list of all types behind "More". */
  primary: boolean;
};

/**
 * All item types, in the order of the list of all types.
 */
export const ITEM_TYPES: readonly ItemTypeInfo[] = [
  { type: ItemTypes.Login, icon: 'key', titleKey: 'itemTypes.login.title', descriptionKey: 'itemTypes.login.description', primary: true },
  { type: ItemTypes.Alias, icon: 'user', titleKey: 'itemTypes.alias.title', descriptionKey: 'itemTypes.alias.description', primary: true },
  { type: ItemTypes.CreditCard, icon: 'credit-card', titleKey: 'itemTypes.creditCard.title', descriptionKey: 'itemTypes.creditCard.description', primary: false },
  { type: ItemTypes.Note, icon: 'document-text', titleKey: 'itemTypes.note.title', descriptionKey: 'itemTypes.note.description', primary: true },
  { type: ItemTypes.Identity, icon: 'identification', titleKey: 'itemTypes.identity.title', descriptionKey: 'itemTypes.identity.description', primary: false },
];

/**
 * The item types the "+" menu lists directly.
 */
export const PRIMARY_ITEM_TYPES: readonly ItemTypeInfo[] = ITEM_TYPES.filter(info => info.primary);

/**
 * The other item types, listed under "More" in the list of all types.
 */
export const SECONDARY_ITEM_TYPES: readonly ItemTypeInfo[] = ITEM_TYPES.filter(info => !info.primary);

/**
 * The translation key of an item type's name, or null for a type this build does not know.
 */
export function itemTypeTitleKey(type: string): TranslationKey | null {
  return ITEM_TYPES.find(info => info.type === type)?.titleKey ?? null;
}

/**
 * Whether an item has a type this build does not know (written by a newer client). Such an item is shown read-only and never written.
 */
export function isUnknownItemType(type: string): boolean {
  return !isItemType(type);
}
