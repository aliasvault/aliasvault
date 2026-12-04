import { getItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import React from 'react';

import Icon from '@/components/shared/Icon';

/**
 * The icon of an item type; a type this build does not know gets a question mark.
 */
const ItemTypeIcon: React.FC<{ itemType: string; className?: string }> = ({ itemType, className = 'w-5 h-5' }) => (
  <Icon name={getItemTypeInfo(itemType)?.icon ?? 'question-mark-circle'} className={className} />
);

export default ItemTypeIcon;
