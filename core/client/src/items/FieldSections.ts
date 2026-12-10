import { FieldCategories, getSystemFieldsForItemType } from '@aliasvault/models/vault';

import type { TranslationKey } from '@aliasvault/i18n';
import type { FieldCategory, ItemType, SystemFieldDefinition } from '@aliasvault/models/vault';

/**
 * A titled block of system fields on the item form and the item page.
 */
export type FieldSection = {
  category: FieldCategory;
  titleKey: TranslationKey;
};

/**
 * A section of an item type with the type's system fields in it.
 */
export type ItemTypeSection = FieldSection & {
  fields: SystemFieldDefinition[];
};

/**
 * All field sections, in display order. The name block, notes and custom fields are laid out by the apps.
 */
export const FIELD_SECTIONS: readonly FieldSection[] = [
  { category: FieldCategories.Login, titleKey: 'items.loginCredentials' },
  { category: FieldCategories.Alias, titleKey: 'common.alias' },
  { category: FieldCategories.Card, titleKey: 'items.cardInformation' },
  { category: FieldCategories.Personal, titleKey: 'itemTypes.identity.sections.personal' },
  { category: FieldCategories.Address, titleKey: 'itemTypes.identity.sections.address' },
  { category: FieldCategories.Contact, titleKey: 'itemTypes.identity.sections.contact' },
  { category: FieldCategories.Wifi, titleKey: 'itemTypes.wifi.title' },
];

/**
 * The sections an item type has system fields in, in display order, each with those fields in display order.
 */
export function getItemTypeSections(itemType: ItemType): ItemTypeSection[] {
  const fields = getSystemFieldsForItemType(itemType);
  return FIELD_SECTIONS.map(section => ({ ...section, fields: fields.filter(field => field.Category === section.category) })).filter(section => section.fields.length > 0);
}
