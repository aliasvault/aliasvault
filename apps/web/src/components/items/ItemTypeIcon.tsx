import { ITEM_TYPES } from '@aliasvault/client/items/ItemTypeRegistry';
import { ItemTypes, type ItemType } from '@aliasvault/models/vault';
import React from 'react';

import Icon from '@/components/shared/Icon';

/**
 * The colored tile behind each type's icon in the list of item types to create, so the types are easy to tell apart.
 */
export const ITEM_TYPE_TILE_CLASSES: Record<ItemType, string> = {
  [ItemTypes.Login]: 'bg-item-type-login/15 text-item-type-login',
  [ItemTypes.Alias]: 'bg-item-type-alias/15 text-item-type-alias',
  [ItemTypes.CreditCard]: 'bg-item-type-credit-card/15 text-item-type-credit-card',
  [ItemTypes.Note]: 'bg-item-type-note/15 text-item-type-note',
  [ItemTypes.Identity]: 'bg-item-type-identity/15 text-item-type-identity',
};

/**
 * The icon of an item type; a type this build does not know gets a question mark.
 */
const ItemTypeIcon: React.FC<{ itemType: string; className?: string }> = ({ itemType, className = 'w-5 h-5' }) => (
  <Icon name={ITEM_TYPES.find(info => info.type === itemType)?.icon ?? 'question-mark-circle'} className={className} />
);

export default ItemTypeIcon;
