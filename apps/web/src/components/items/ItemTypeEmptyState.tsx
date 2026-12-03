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
 * Empty state of an item type filter, a full-width row with a dashed border: the type's icon, what the type is for, and a create action.
 */
const ItemTypeEmptyState: React.FC<ItemTypeEmptyStateProps> = ({ itemType, onCreate }) => {
  const { t } = useTranslation();
  const info = getItemTypeInfo(itemType);

  return (
    <button type="button" id={`create-item-${itemType}`} onClick={onCreate} className="col-span-full min-w-0 px-3 py-2.5 md:p-4 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 hover:border-primary-500 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-colors">
      <span className="flex flex-row items-center gap-3 md:gap-4 text-left">
        <span className="flex-shrink-0 inline-block w-9 h-9 md:w-12 md:h-12 [&>svg]:w-full [&>svg]:h-full" dangerouslySetInnerHTML={{ __html: ItemTypeIconSvgs[getItemTypeIcon({ ItemType: itemType, Fields: [] })] }} />
        <span className="min-w-0 flex-1">
          <span className="block text-gray-900 dark:text-gray-100">{t(info?.addNewKey ?? 'items.addNewItem')}</span>
          {info && <span className="block text-sm text-gray-600 dark:text-gray-400">{t(info.descriptionKey)}</span>}
        </span>
      </span>
    </button>
  );
};

export default ItemTypeEmptyState;
