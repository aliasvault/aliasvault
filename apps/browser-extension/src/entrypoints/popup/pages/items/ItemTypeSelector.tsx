import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { ITEM_TYPE_OPTIONS, type ItemTypeOption } from '@/entrypoints/popup/components/Items/ItemTypeSelector';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';

import type { ItemType } from '@aliasvault/models/vault';

/**
 * List of all item types with a short explanation each: the types the "+" menu offers, then below a divider the rest.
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
   * Open the create page for the type, in the folder the list was opened from. It replaces this page, so going back
   * from the create page returns to the item list.
   */
  const selectType = (type: ItemType): void => {
    const params = new URLSearchParams(searchParams);
    params.set('type', type);
    navigate(`/items/add?${params.toString()}`, { replace: true });
  };

  /**
   * One item type row.
   */
  const renderType = (option: ItemTypeOption): React.ReactNode => (
    <button
      key={option.type}
      id={`select-item-type-${option.type}`}
      type="button"
      onClick={() => selectType(option.type)}
      className="w-full flex items-center gap-3 px-3 py-2.5 text-left bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
    >
      <span className={`flex items-center justify-center w-10 h-10 shrink-0 rounded-lg ${option.tileClass}`}>
        {option.iconSvg}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-medium text-gray-900 dark:text-white">{t(option.titleKey)}</span>
        <span className="block text-sm leading-snug text-gray-600 dark:text-gray-400">{t(option.descriptionKey)}</span>
      </span>
      <Icon name="chevron-right" className="w-4 h-4 shrink-0 text-gray-400" />
    </button>
  );

  return (
    <div>
      <div className="space-y-2">{ITEM_TYPE_OPTIONS.filter(option => option.primary).map(renderType)}</div>
      <hr className="my-4 border-gray-200 dark:border-gray-700" />
      <div className="space-y-2">{ITEM_TYPE_OPTIONS.filter(option => !option.primary).map(renderType)}</div>
    </div>
  );
};

export default ItemTypeSelector;
