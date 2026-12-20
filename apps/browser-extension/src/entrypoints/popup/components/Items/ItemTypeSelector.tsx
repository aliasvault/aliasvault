import { ITEM_TYPES, getItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import MenuBackdrop, { ABOVE_MENU_BACKDROP } from '@/entrypoints/popup/components/MenuBackdrop';

import type { ItemType } from '@aliasvault/models/vault';

type ItemTypeSelectorProps = {
  selectedType: ItemType;
  showDropdown: boolean;
  onDropdownToggle: (show: boolean) => void;
  onTypeChange: (type: ItemType) => void;
  /** Controls at the right end of the bar, behind a divider. */
  actions?: React.ReactNode;
  /** Whether a popover opened from the actions is showing, which lifts the bar above the backdrop like the type menu. */
  actionsMenuOpen?: boolean;
  onActionsMenuClose?: () => void;
};

/**
 * The bar above the item form: the item type as a dropdown, and room for item actions at the right.
 */
const ItemTypeSelector: React.FC<ItemTypeSelectorProps> = ({
  selectedType,
  showDropdown,
  onDropdownToggle,
  onTypeChange,
  actions,
  actionsMenuOpen = false,
  onActionsMenuClose
}) => {
  const { t } = useTranslation();

  const selectedTypeInfo = getItemTypeInfo(selectedType);
  const anyMenuOpen = showDropdown || actionsMenuOpen;

  return (
    <div className="relative">
      {anyMenuOpen && <MenuBackdrop onClose={() => {
        onDropdownToggle(false);
        onActionsMenuClose?.();
      }} />}
      <div className={`relative rounded-lg ${anyMenuOpen ? `${ABOVE_MENU_BACKDROP} bg-gray-100 dark:bg-gray-900` : ''}`}>
        <div className="flex items-stretch bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg">
          <button
            type="button"
            id="item-type-selector"
            onClick={() => {
              onActionsMenuClose?.();
              onDropdownToggle(!showDropdown);
            }}
            aria-expanded={showDropdown}
            className={`group flex-1 min-w-0 px-4 py-2.5 flex items-center gap-2 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500 ${actions ? 'rounded-l-[7px]' : 'rounded-[7px]'} ${showDropdown ? 'bg-primary-100 dark:bg-primary-900/40' : 'hover:bg-primary-100 dark:hover:bg-primary-900/40'}`}
          >
            {selectedTypeInfo && <Icon name={selectedTypeInfo.icon} className="w-4 h-4 shrink-0 text-primary-700 dark:text-primary-400" />}
            <span className="flex-1 min-w-0 text-sm font-medium text-primary-900 dark:text-primary-300 truncate">{selectedTypeInfo ? t(selectedTypeInfo.titleKey) : ''}</span>
            <span className="shrink-0 text-xs text-primary-900/75 dark:text-primary-400/80">{t('itemTypes.typeLabel')}</span>
            <Icon name="chevron-down" className={`w-4 h-4 shrink-0 text-primary-700 group-hover:text-primary-900 dark:text-primary-400 dark:group-hover:text-primary-300 transition-transform ${showDropdown ? 'rotate-180' : ''}`} />
          </button>
          {/* While the menu is open a press on the actions closes the menu and still reaches the action */}
          {actions && (
            <div onClickCapture={showDropdown ? (): void => onDropdownToggle(false) : undefined} className="flex items-stretch border-l border-primary-200 dark:border-primary-800">
              {actions}
            </div>
          )}
        </div>

        {showDropdown && (
          <div className="absolute z-20 left-0 right-0 top-full mt-1 overflow-hidden bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl ring-1 ring-black/5 dark:ring-white/10">
            {ITEM_TYPES.map((option) => {
              const isSelected = selectedType === option.type;
              return (
                <button
                  key={option.type}
                  type="button"
                  id={`item-type-option-${option.type}`}
                  onClick={() => onTypeChange(option.type)}
                  className={`w-full px-4 py-2.5 text-left flex items-center gap-3 border-b border-gray-100 dark:border-gray-700 last:border-b-0 ${
                    isSelected ? 'bg-gray-50 dark:bg-gray-700/50' : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'
                  }`}
                >
                  <span className={isSelected ? 'text-primary-600 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400'}>
                    <Icon name={option.icon} className="w-5 h-5" />
                  </span>
                  <span className="font-medium text-sm text-gray-900 dark:text-white">{t(option.titleKey)}</span>
                  {isSelected && (
                    <Icon name="check" className="w-5 h-5 ml-auto shrink-0 text-primary-600 dark:text-primary-400" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default ItemTypeSelector;
