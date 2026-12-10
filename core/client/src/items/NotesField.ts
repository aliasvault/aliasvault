import { ItemTypes } from '@aliasvault/models/vault';

import type { ItemType } from '@aliasvault/models/vault';

/**
 * Whether the item form shows the notes field by default: for a note that holds nothing else yet, so its text can be typed at once.
 */
export function isNotesFieldShownByDefault(itemType: ItemType, hasCustomFields: boolean, hasAttachments: boolean): boolean {
  return itemType === ItemTypes.Note && !hasCustomFields && !hasAttachments;
}
