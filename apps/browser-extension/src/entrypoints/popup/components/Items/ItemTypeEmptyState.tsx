import { getItemTypeIcon, getItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import { ItemTypeIconSvgs } from '@aliasvault/models/icons';
import React from 'react';
import { useTranslation } from 'react-i18next';

import type { ItemType } from '@aliasvault/models/vault';

type ItemTypeEmptyStateProps = {
  itemType: ItemType;
  onCreate: () => void;
};

/**
 * Empty state of an item type filter, shaped like an item row with a dashed border: the type's icon, what the type is for, and a create action.
 */
const ItemTypeEmptyState: React.FC<ItemTypeEmptyStateProps> = ({ itemType, onCreate }) => {
  const { t } = useTranslation();
  const info = getItemTypeInfo(itemType);

  return (
    <button type="button" id={`create-item-${itemType}`} onClick={onCreate} className="w-full p-2 border border-dashed border-gray-300 dark:border-gray-600 rounded-md flex items-center text-left hover:border-primary-500 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-colors">
      <span className="block w-8 h-8 mr-2 flex-shrink-0" dangerouslySetInnerHTML={{ __html: ItemTypeIconSvgs[getItemTypeIcon({ ItemType: itemType, Fields: [] })] }} />
      <span className="flex-1 min-w-0">
        <span className="block font-medium text-gray-900 dark:text-white">{t(info?.addNewKey ?? 'items.addNewItem')}</span>
        {info && <span className="block text-sm text-gray-600 dark:text-gray-400">{t(info.descriptionKey)}</span>}
      </span>
    </button>
  );
};

export default ItemTypeEmptyState;
