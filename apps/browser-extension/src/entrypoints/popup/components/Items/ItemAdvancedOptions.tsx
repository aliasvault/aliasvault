import { itemTypeSupportsAutofill } from '@aliasvault/client/items/ItemTypeRegistry';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { ToggleSwitch } from '@/entrypoints/popup/components/Settings/SettingsMenu';

import type { Item } from '@aliasvault/models/vault';

/**
 * Whether the item has any advanced option, and so shows the gear.
 */
export function hasAdvancedOptions(item: Pick<Item, 'ItemType'>): boolean {
  return itemTypeSupportsAutofill(item.ItemType);
}

type ItemAdvancedOptionsProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  isHiddenFromAutofill: boolean;
  onHiddenFromAutofillChange: (hidden: boolean) => void;
};

/**
 * Gear that opens the item's less used options in a small popover; the item type bar draws the backdrop.
 */
const ItemAdvancedOptions: React.FC<ItemAdvancedOptionsProps> = ({ isOpen, onOpenChange, isHiddenFromAutofill, onHiddenFromAutofillChange }) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    /**
     * Close the popover on Escape.
     */
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return (): void => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onOpenChange]);

  return (
    <div className="relative flex shrink-0">
      <button
        id="item-advanced-options"
        type="button"
        onClick={() => onOpenChange(!isOpen)}
        title={t('settings.advancedOptions')}
        aria-label={t('settings.advancedOptions')}
        aria-expanded={isOpen}
        className={`flex items-center px-3 rounded-r-[7px] transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500 ${isOpen ? 'bg-primary-100 text-primary-900 dark:bg-primary-900/50 dark:text-primary-200' : 'text-primary-700 hover:text-primary-900 hover:bg-primary-100 dark:text-primary-400 dark:hover:text-primary-300 dark:hover:bg-primary-900/40'}`}
      >
        <Icon name="cog" className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`} />
      </button>
      {isOpen && (
        <>
          <div className="absolute right-[15px] top-full mt-[3px] w-2.5 h-2.5 rotate-45 border-l border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 z-30" />
          <div
            role="dialog"
            aria-label={t('settings.advancedOptions')}
            className="absolute right-0 top-full mt-2 w-56 p-3 flex items-center justify-between gap-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl ring-1 ring-black/5 dark:ring-white/10 z-20"
          >
            <span className="min-w-0 text-sm font-medium text-gray-900 dark:text-white">{t('items.autofillVisibility.show')}</span>
            <ToggleSwitch id="item-show-in-autofill" label={t('items.autofillVisibility.show')} checked={!isHiddenFromAutofill} onChange={() => onHiddenFromAutofillChange(!isHiddenFromAutofill)} />
          </div>
        </>
      )}
    </div>
  );
};

export default ItemAdvancedOptions;
