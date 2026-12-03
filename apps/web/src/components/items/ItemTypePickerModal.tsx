import { PRIMARY_ITEM_TYPES, SECONDARY_ITEM_TYPES, type ItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import React from 'react';
import { useTranslation } from 'react-i18next';

import ItemTypeIcon, { ITEM_TYPE_TILE_CLASSES } from '@/components/items/ItemTypeIcon';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';

import type { ItemType } from '@aliasvault/models/vault';

type ItemTypePickerModalProps = {
  onSelect: (type: ItemType) => void;
  onClose: () => void;
};

/**
 * Modal listing all item types with a short explanation each.
 */
const ItemTypePickerModal: React.FC<ItemTypePickerModalProps> = ({ onSelect, onClose }) => {
  const { t } = useTranslation();

  /**
   * One item type row.
   */
  const renderType = ({ type, titleKey, descriptionKey }: ItemTypeInfo): React.ReactNode => (
    <li key={type}>
      <button type="button" id={`select-item-type-${type}`} onClick={() => onSelect(type)} className="group w-full flex items-center gap-3 px-3 py-2.5 text-left rounded-lg border border-gray-200 hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:hover:border-gray-600 dark:hover:bg-gray-700/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 transition-colors">
        <span className={`flex items-center justify-center w-9 h-9 shrink-0 rounded-lg ${ITEM_TYPE_TILE_CLASSES[type]}`}>
          <ItemTypeIcon itemType={type} className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium text-gray-900 dark:text-white">{t(titleKey)}</span>
          <span className="block text-sm leading-snug text-gray-600 dark:text-gray-400">{t(descriptionKey)}</span>
        </span>
        <Icon name="chevron-right" className="w-4 h-4 shrink-0 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300" />
      </button>
    </li>
  );

  return (
    <FormModal isOpen title={t('items.addNewItem')} showDefaultFooter={false} showCloseButton maxWidth="lg" onClose={onClose}>
      <div id="itemTypePicker">
        <ul className="space-y-2">{PRIMARY_ITEM_TYPES.map(renderType)}</ul>
        <hr className="my-4 border-gray-200 dark:border-gray-700" />
        <ul className="space-y-2">{SECONDARY_ITEM_TYPES.map(renderType)}</ul>
      </div>
    </FormModal>
  );
};

export default ItemTypePickerModal;
