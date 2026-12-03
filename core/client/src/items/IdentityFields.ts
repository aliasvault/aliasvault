import { FieldCategories, FieldKey, getFieldValue } from '@aliasvault/models/vault';

import type { TranslationKey } from '@aliasvault/i18n';
import type { FieldCategory, Item } from '@aliasvault/models/vault';

/**
 * A section of an identity on the item form and the item page.
 */
export type IdentitySection = {
  category: FieldCategory;
  titleKey: TranslationKey;
};

/**
 * The sections of an identity, in display order.
 */
export const IDENTITY_SECTIONS: readonly IdentitySection[] = [
  { category: FieldCategories.Personal, titleKey: 'itemTypes.identity.sections.personal' },
  { category: FieldCategories.Contact, titleKey: 'itemTypes.identity.sections.contact' },
  { category: FieldCategories.Address, titleKey: 'itemTypes.identity.sections.address' },
];

/**
 * An identity's address as text to paste, one line each for the street, the second line, postal code and city, state and country.
 */
export function formatIdentityAddress(item: Item): string {
  /**
   * The trimmed value of a field, or an empty string.
   */
  const value = (fieldKey: string): string => getFieldValue(item, fieldKey)?.trim() ?? '';
  const cityLine = [value(FieldKey.IdentityPostalCode), value(FieldKey.IdentityCity)].filter(Boolean).join(' ');
  return [value(FieldKey.IdentityAddressLine1), value(FieldKey.IdentityAddressLine2), cityLine, value(FieldKey.IdentityState), value(FieldKey.IdentityCountry)].filter(Boolean).join('\n');
}
