import { itemTypeSupportsAutofill } from '@aliasvault/client/items/ItemTypeRegistry';
import { type Item } from '@aliasvault/models/vault';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';
import { CheckboxBox } from '@/components/shared/SelectCheckbox';

/**
 * Whether the item has any advanced option, and so shows the gear.
 */
export function hasAdvancedOptions(item: Pick<Item, 'ItemType'>): boolean {
  return itemTypeSupportsAutofill(item.ItemType);
}

type ItemAdvancedOptionsProps = {
  isHiddenFromAutofill: boolean;
  onHiddenFromAutofillChange: (hidden: boolean) => void;
};

/**
 * Gear at the end of the item type pill that opens the item's less used options in a small popover.
 */
const ItemAdvancedOptions: React.FC<ItemAdvancedOptionsProps> = ({ isHiddenFromAutofill, onHiddenFromAutofillChange }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    /**
     * Close the popover on Escape.
     */
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    /**
     * Close the popover on a press outside it; the press still reaches its target, so Save works with the popover open.
     */
    const handlePointerDown = (e: PointerEvent): void => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return (): void => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative flex">
      <button
        id="item-advanced-options"
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        title={t('settings.advancedOptions')}
        aria-label={t('settings.advancedOptions')}
        aria-expanded={isOpen}
        className={`flex items-center px-2.5 rounded-r-[7px] focus:outline-none focus:ring-2 focus:ring-primary-500 transition-colors ${isOpen ? 'bg-primary-100 text-primary-900 dark:bg-primary-900/50 dark:text-primary-200' : 'text-primary-600 hover:text-primary-900 hover:bg-primary-100 dark:text-primary-400 dark:hover:text-primary-300 dark:hover:bg-primary-900/40'}`}
      >
        <Icon name="cog" className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`} />
      </button>
      {isOpen && (
        <>
          <div className="absolute right-[13px] top-full mt-[3px] w-2.5 h-2.5 rotate-45 border-l border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 z-30" />
          <div
            role="dialog"
            aria-label={t('settings.advancedOptions')}
            className="absolute right-0 top-full mt-2 w-56 p-3 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl ring-1 ring-black/5 dark:ring-white/10 z-20"
          >
            <button
              id="item-show-in-autofill"
              type="button"
              role="checkbox"
              aria-checked={!isHiddenFromAutofill}
              onClick={() => onHiddenFromAutofillChange(!isHiddenFromAutofill)}
              className="group/checkbox w-full flex items-center gap-3 text-left focus:outline-none"
            >
              <CheckboxBox isSelected={!isHiddenFromAutofill} />
              <span className="text-sm font-medium text-gray-900 dark:text-white">{t('items.autofillVisibility.show')}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default ItemAdvancedOptions;
