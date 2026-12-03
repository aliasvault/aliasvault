import { ITEM_TYPES, type ItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import { ItemTypes } from '@aliasvault/models/vault';
import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

import type { ItemType } from '@aliasvault/models/vault';

/**
 * The colored tile behind each type's icon in the list of item types to create, so the types are easy to tell apart.
 */
const ITEM_TYPE_TILE_CLASSES: Record<ItemType, string> = {
  [ItemTypes.Login]: 'bg-item-type-login/15 text-item-type-login',
  [ItemTypes.Alias]: 'bg-item-type-alias/15 text-item-type-alias',
  [ItemTypes.CreditCard]: 'bg-item-type-credit-card/15 text-item-type-credit-card',
  [ItemTypes.Note]: 'bg-item-type-note/15 text-item-type-note',
  [ItemTypes.Identity]: 'bg-item-type-identity/15 text-item-type-identity',
};

/**
 * Item type option: the shared type info plus its icon and icon tile classes.
 */
type ItemTypeOption = ItemTypeInfo & {
  iconSvg: React.ReactNode;
  tileClass: string;
};

/**
 * All item types with their icons, in menu order.
 */
const ITEM_TYPE_OPTIONS: ItemTypeOption[] = ITEM_TYPES.map(info => ({ ...info, iconSvg: <Icon name={info.icon} className="w-5 h-5" />, tileClass: ITEM_TYPE_TILE_CLASSES[info.type] }));

type ItemTypeSelectorProps = {
  selectedType: ItemType;
  showDropdown: boolean;
  onDropdownToggle: (show: boolean) => void;
  onTypeChange: (type: ItemType) => void;
};

/**
 * Item type selector component with dropdown menu.
 */
const ItemTypeSelector: React.FC<ItemTypeSelectorProps> = ({
  selectedType,
  showDropdown,
  onDropdownToggle,
  onTypeChange
}) => {
  const { t } = useTranslation();

  const selectedTypeOption = ITEM_TYPE_OPTIONS.find(opt => opt.type === selectedType);

  return (
    <div className="relative">
      <div className="relative w-full px-4 py-2 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg flex items-center gap-2">
        <button
          type="button"
          id="item-type-selector"
          onClick={() => onDropdownToggle(!showDropdown)}
          className="peer absolute inset-0 rounded-lg"
          aria-label={t('itemTypes.typeLabel')}
        />
        <span className="relative flex items-center gap-2 min-w-0 pointer-events-none peer-hover:opacity-80 transition-opacity">
          <span className="shrink-0 text-primary-600 dark:text-primary-400">
            {selectedTypeOption?.iconSvg}
          </span>
          <span className="text-primary-700 dark:text-primary-300 font-medium text-sm truncate">
            {selectedTypeOption ? t(selectedTypeOption.titleKey) : ''}
          </span>
        </span>
        <span className="relative flex-1 flex items-center justify-end gap-1 min-w-0 pointer-events-none peer-hover:opacity-80 transition-opacity">
          <span className="text-xs text-primary-600/80 dark:text-primary-400/80 truncate">
            {t('itemTypes.typeLabel')}
          </span>
          <Icon name="chevron-down" className={`w-4 h-4 shrink-0 text-primary-500 transition-transform ${showDropdown ? 'rotate-180' : ''}`} />
        </span>
      </div>

      {/* Type Dropdown Menu */}
      {showDropdown && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => onDropdownToggle(false)}
          />
          <div className="absolute z-20 mt-1 w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md shadow-lg">
            {ITEM_TYPE_OPTIONS.map((option) => (
              <button
                key={option.type}
                type="button"
                id={`item-type-option-${option.type}`}
                onClick={() => onTypeChange(option.type)}
                className={`w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-3 border-b border-gray-100 dark:border-gray-700 last:border-b-0 ${
                  selectedType === option.type
                    ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300'
                    : 'text-gray-900 dark:text-white'
                }`}
              >
                <span className={selectedType === option.type ? 'text-primary-600 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400'}>
                  {option.iconSvg}
                </span>
                <span className="font-medium text-sm">
                  {t(option.titleKey)}
                </span>
                {selectedType === option.type && (
                  <Icon name="check" className="w-5 h-5 ml-auto text-primary-600 dark:text-primary-400" />
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default ItemTypeSelector;
export { ITEM_TYPE_OPTIONS };
export type { ItemTypeOption };
