import { wrapCustomFieldsInSection } from './CustomFieldSections';

import type { Translate } from './fieldRules/FieldValidation';
import type { Item } from '@aliasvault/models/vault';

/*
 * Conversions of a loaded item for the item pages and forms, mostly for data written by older app versions, applied in
 * this order. They only change the item in memory; an item form that saves the item stores the result.
 */
const conversionSteps = [
  /**
   * Added in 0.33.0 (2026-12-09).
   * Reason: every custom field belongs to a section since 0.33.0, so the custom fields of older items get a first section.
   * Can be deleted: no, older items keep their fields without a section until they are edited, and importers still create them.
   */
  <T extends Pick<Item, 'Fields'>>(item: T, t: Translate): T => wrapCustomFieldsInSection(item, t('common.customFields')),
];

/**
 * The item as the item page and the item form show it; call it on every item they load.
 */
export function prepareItemForDisplay<T extends Pick<Item, 'Fields'>>(item: T, t: Translate): T {
  return conversionSteps.reduce((converted, step) => step(converted, t), item);
}
