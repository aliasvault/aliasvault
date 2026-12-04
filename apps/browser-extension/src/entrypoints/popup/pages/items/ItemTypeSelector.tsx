import { PRIMARY_ITEM_TYPES, SECONDARY_ITEM_TYPES, type ItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';

import type { ItemType } from '@aliasvault/models/vault';

/**
 * List of all item types with a short explanation each, in two groups styled like the settings menu: the types the "+" menu offers, then the rest.
 * Picking one opens the create page for it.
 */
const ItemTypeSelector: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { setIsInitialLoading } = useLoading();

  useEffect(() => {
    setIsInitialLoading(false);
  }, [setIsInitialLoading]);

  /**
   * Open the create page for the type, in the folder the list was opened from.
   */
  const selectType = (type: ItemType): void => {
    const params = new URLSearchParams(searchParams);
    params.set('type', type);
    navigate(`/items/add?${params.toString()}`, { replace: true });
  };

  /**
   * One item type row.
   */
  const renderType = (option: ItemTypeInfo): React.ReactNode => (
    <button
      key={option.type}
      id={`select-item-type-${option.type}`}
      type="button"
      onClick={() => selectType(option.type)}
      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 transition-colors"
    >
      <span className="flex items-center justify-center w-10 h-10 shrink-0 rounded-lg" style={{ backgroundColor: `${option.color}26`, color: option.color }}>
        <Icon name={option.icon} className="w-5 h-5" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-medium text-gray-900 dark:text-white">{t(option.titleKey)}</span>
        <span className="block text-sm leading-snug text-gray-600 dark:text-gray-400">{t(option.descriptionKey)}</span>
      </span>
      <Icon name="chevron-right" className="w-4 h-4 shrink-0 text-gray-400" />
    </button>
  );

  /**
   * A group of item types in a card with dividers.
   */
  const renderGroup = (options: readonly ItemTypeInfo[]): React.ReactNode => (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden divide-y divide-gray-200 dark:divide-gray-700">{options.map(renderType)}</div>
  );

  return (
    <div className="space-y-3">
      {renderGroup(PRIMARY_ITEM_TYPES)}
      {renderGroup(SECONDARY_ITEM_TYPES)}
    </div>
  );
};

export default ItemTypeSelector;
