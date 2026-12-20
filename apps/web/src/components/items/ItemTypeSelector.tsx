import { ITEM_TYPES, getItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import { type ItemType } from '@aliasvault/models/vault';
import React, { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import ItemTypeIcon from '@/components/items/ItemTypeIcon';
import Icon from '@/components/shared/Icon';
import MenuBackdrop, { ABOVE_MENU_BACKDROP } from '@/components/shared/MenuBackdrop';

type ItemTypeSelectorProps = {
  selectedType: ItemType;
  onSelectedTypeChange: (itemType: ItemType) => void;
  showDropdown: boolean;
  onShowDropdownChange: (show: boolean) => void;
  actions?: React.ReactNode;
  actionsMenuOpen?: boolean;
  onActionsMenuClose?: () => void;
};

type ItemTypePillProps = {
  itemType: ItemType;
  /** Makes the pill the dropdown toggle of the edit page; without it the pill is a muted read-only label. */
  onClick?: () => void;
  isOpen?: boolean;
  actions?: React.ReactNode;
};

/**
 * Pill showing the item type, with its description as a tooltip on the read-only pill; nothing for a type this build does not know.
 */
export const ItemTypePill: React.FC<ItemTypePillProps> = ({ itemType, onClick, isOpen = false, actions }) => {
  const { t } = useTranslation();
  const info = getItemTypeInfo(itemType);
  if (!info) {
    return null;
  }
  const { titleKey, descriptionKey } = info;

  if (!onClick) {
    return (
      <span title={t(descriptionKey)} className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md">
        <span className="shrink-0 text-gray-500 dark:text-gray-400"><ItemTypeIcon itemType={itemType} className="w-3.5 h-3.5" /></span>
        <span className="text-xs font-medium whitespace-nowrap text-gray-700 dark:text-gray-300">{t(titleKey)}</span>
      </span>
    );
  }

  return (
    <div className="inline-flex items-stretch bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-lg">
      <button type="button" id="itemTypeSelectorToggle" onClick={onClick} className={`inline-flex items-center gap-1.5 pl-3 pr-2.5 py-1 hover:bg-primary-100 dark:hover:bg-primary-900/40 focus:outline-none focus:ring-2 focus:ring-primary-500 transition-colors ${actions ? 'rounded-l-[7px]' : 'rounded-[7px]'}`}>
        <span className="shrink-0 text-primary-600 dark:text-primary-400"><ItemTypeIcon itemType={itemType} className="w-4 h-4" /></span>
        <span className="text-sm font-medium whitespace-nowrap text-primary-900 dark:text-primary-300">{t(titleKey)}</span>
        <span className="ml-1 text-xs whitespace-nowrap text-gray-700 dark:text-primary-400/70">{t('itemTypes.typeLabel')}</span>
        <Icon name="chevron-down" className={`w-3.5 h-3.5 shrink-0 text-primary-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {/* While the menu is open a press on the actions closes the menu and still reaches the action */}
      {actions && <div onClickCapture={isOpen ? onClick : undefined} className="flex items-stretch border-l border-primary-200 dark:border-primary-800">{actions}</div>}
    </div>
  );
};

/**
 * Dropdown to pick the item type.
 */
const ItemTypeSelector: React.FC<ItemTypeSelectorProps> = ({ selectedType, onSelectedTypeChange, showDropdown, onShowDropdownChange, actions, actionsMenuOpen = false, onActionsMenuClose }) => {
  const { t } = useTranslation();
  const close = useCallback(() => onShowDropdownChange(false), [onShowDropdownChange]);
  const anyMenuOpen = showDropdown || actionsMenuOpen;

  useEffect(() => {
    if (!showDropdown) {
      return;
    }
    /**
     * Close on Escape.
     */
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        close();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return (): void => document.removeEventListener('keydown', onKeyDown);
  }, [showDropdown, close]);

  return (
    <div className="relative inline-block">
      {anyMenuOpen && <MenuBackdrop onClose={() => {
        close();
        onActionsMenuClose?.();
      }} />}
      <div className={`relative inline-flex rounded-lg ${anyMenuOpen ? `${ABOVE_MENU_BACKDROP} bg-gray-100 dark:bg-gray-900` : ''}`}>
        <ItemTypePill itemType={selectedType} onClick={() => {
          onActionsMenuClose?.();
          onShowDropdownChange(!showDropdown);
        }} isOpen={showDropdown} actions={actions} />
      </div>

      {showDropdown && (
        <div className={`absolute left-0 ${ABOVE_MENU_BACKDROP} mt-2 w-56 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg overflow-hidden`}>
          {ITEM_TYPES.map(({ type: itemType, titleKey }) => {
            const selected = selectedType === itemType;
            return (
              <button key={itemType} type="button" id={`itemTypeSelector_${itemType}`} onClick={() => {
                if (!selected) {
                  onSelectedTypeChange(itemType);
                }
                onShowDropdownChange(false);
              }} className={`w-full px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-3 border-b border-gray-100 dark:border-gray-700 last:border-b-0 ${selected ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-900 dark:text-primary-300' : 'text-gray-900 dark:text-white'}`}>
                <span className={selected ? 'text-primary-600 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400'}><ItemTypeIcon itemType={itemType} /></span>
                <span className="font-medium text-sm">{t(titleKey)}</span>
                {selected && (
                  <Icon name="check" className="w-5 h-5 ml-auto text-primary-600 dark:text-primary-400" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ItemTypeSelector;
