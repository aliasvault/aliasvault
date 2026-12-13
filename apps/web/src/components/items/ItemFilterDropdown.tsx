import { FEATURE_FILTERS, ItemFilter, isItemTypeFilter, type ItemFilterCounts, type ItemFilterType } from '@aliasvault/client/items/ItemFilters';
import { ITEM_TYPES, itemTypeTitleKey } from '@aliasvault/client/items/ItemTypeRegistry';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import FolderIcon from '@/components/folders/FolderIcon';
import Icon from '@/components/shared/Icon';
import { useClickOutside } from '@/hooks/useClickOutside';

type ItemFilterDropdownProps = {
  title: string;
  count?: number;
  titleFolder?: { isShared: boolean };
  activeFilter: ItemFilterType | null;
  /** How many items each filter matches; leave out to show no counts. */
  counts?: ItemFilterCounts;
  isRecentlyDeletedActive?: boolean;
  recentlyDeletedCount: number;
  titleActions?: React.ReactNode;
  onSelectFilter: (filter: ItemFilterType) => void;
  onSelectRecentlyDeleted: () => void;
};

/**
 * Page title which acts as a filter dropdown when clicked; all items and the item types sit on a second panel.
 */
const ItemFilterDropdown: React.FC<ItemFilterDropdownProps> = ({ title, count, titleFolder, activeFilter, counts, isRecentlyDeletedActive = false, recentlyDeletedCount, titleActions, onSelectFilter, onSelectRecentlyDeleted }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [showTypes, setShowTypes] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  /**
   * Close the menu.
   */
  const close = useCallback((): void => setIsOpen(false), []);
  useClickOutside([buttonRef, menuRef], close, isOpen);

  /**
   * Whether a filter is the active one.
   */
  const isActive = (filter: ItemFilterType): boolean => !isRecentlyDeletedActive && activeFilter === filter;
  const activeTypeKey = !isRecentlyDeletedActive && activeFilter && isItemTypeFilter(activeFilter) ? itemTypeTitleKey(activeFilter) : null;
  const isItemsActive = isActive(ItemFilter.All) || activeTypeKey !== null;

  /**
   * Open or close the menu, always on the main panel.
   */
  const toggleOpen = (): void => {
    setShowTypes(false);
    setIsOpen(!isOpen);
  };

  /**
   * Pick a filter and close.
   */
  const pickFilter = (filter: ItemFilterType): void => {
    setIsOpen(false);
    onSelectFilter(filter);
  };

  /**
   * The classes of a menu row.
   */
  const rowClass = (active: boolean): string => `w-full flex items-center gap-2 text-left px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 ${active ? 'font-medium text-primary-600 dark:text-primary-400' : 'text-gray-700 dark:text-gray-300'}`;

  /**
   * The classes of a neutral row icon.
   */
  const iconClass = (active: boolean): string => `w-5 h-5 shrink-0 ${active ? 'text-primary-600 dark:text-primary-400' : 'text-gray-600 dark:text-gray-400'}`;

  /**
   * The item count at the end of a row; nothing for zero or when counts are not known.
   */
  const renderCount = (value: number | undefined, active: boolean): React.ReactNode => (value ? (
    <span className={`ml-auto pl-3 tabular-nums ${active ? 'text-primary-600 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400'}`}>{value}</span>
  ) : null);

  /**
   * The main panel: the items row that opens the type panel, the feature filters and Recently Deleted.
   */
  const renderMainPanel = (): React.ReactNode => (
    <>
      <button id="item-filter-types" onClick={() => setShowTypes(true)} className={rowClass(isItemsActive)}>
        <Icon name="collection" className={iconClass(isItemsActive)} />
        <span>{t('items.title')}</span>
        <span className="ml-auto flex items-center gap-1 pl-3 min-w-0">
          {isItemsActive && <span className="truncate">{activeTypeKey ? t(activeTypeKey) : t('common.all')}</span>}
          <Icon name="chevron-right" className="w-4 h-4 shrink-0 text-gray-400 dark:text-gray-500" />
        </span>
      </button>

      <div className="border-t border-gray-200 dark:border-gray-700"></div>

      {FEATURE_FILTERS.map(({ filter, icon, titleKey }) => (
        <button key={filter} onClick={() => pickFilter(filter)} className={rowClass(isActive(filter))}>
          <Icon name={icon} className={iconClass(isActive(filter))} />
          <span>{t(titleKey)}</span>
          {renderCount(counts?.[filter], isActive(filter))}
        </button>
      ))}

      <div className="border-t border-gray-200 dark:border-gray-700"></div>

      <button onClick={() => {
        setIsOpen(false); onSelectRecentlyDeleted();
      }} className={rowClass(isRecentlyDeletedActive)}>
        <Icon name="trash" className={iconClass(isRecentlyDeletedActive)} />
        <span>{t('items.recentlyDeleted.title')}</span>
        {renderCount(recentlyDeletedCount, isRecentlyDeletedActive)}
      </button>
    </>
  );

  /**
   * The item type panel: a back row, all items, and one row per type with its icon in the type color.
   */
  const renderTypesPanel = (): React.ReactNode => (
    <>
      <button onClick={() => setShowTypes(false)} aria-label={t('common.back')} className="w-full flex items-center gap-2 px-4 py-2 text-left text-sm font-medium text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-700">
        <Icon name="chevron-left" className="w-5 h-5 shrink-0 text-gray-600 dark:text-gray-400" />
        <span>{t('items.title')}</span>
      </button>
      <div className="border-t border-gray-200 dark:border-gray-700"></div>
      <button id="item-filter-type-all" onClick={() => pickFilter(ItemFilter.All)} className={rowClass(isActive(ItemFilter.All))}>
        <Icon name="collection" className={iconClass(isActive(ItemFilter.All))} />
        <span>{t('common.all')}</span>
        {renderCount(counts?.[ItemFilter.All], isActive(ItemFilter.All))}
      </button>
      {ITEM_TYPES.map(({ type, icon, color, titleKey }) => (
        <button key={type} id={`item-filter-type-${type}`} onClick={() => pickFilter(type)} className={rowClass(isActive(type))}>
          <Icon name={icon} className="w-5 h-5 shrink-0" style={{ color }} />
          <span>{t(titleKey)}</span>
          {renderCount(counts?.[type], isActive(type))}
        </button>
      ))}
    </>
  );

  return (
    <div className="relative flex items-center gap-2">
      <button ref={buttonRef} onClick={toggleOpen} className="flex items-center gap-2 text-gray-900 dark:text-white hover:text-gray-700 dark:hover:text-gray-300 focus:outline-none">
        <h1 className="flex items-baseline gap-1.5 text-xl font-semibold tracking-tight text-gray-900 dark:text-white sm:text-2xl">
          {titleFolder && <FolderIcon isShared={titleFolder.isShared} className="w-5 h-5 self-center text-primary-500" />}
          <span>{title}</span>
          {count !== undefined && (
            <span className="text-base text-gray-500 dark:text-gray-400">({count})</span>
          )}
        </h1>
        <Icon name="chevron-down" className="w-5 h-5" />
      </button>

      {titleActions}

      {isOpen && (
        <div ref={menuRef} className="absolute left-0 top-full z-40 mt-2 w-64 origin-top-left overflow-hidden rounded-md bg-white shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none dark:bg-gray-800 dark:shadow-xl dark:shadow-black/40 dark:ring-gray-600 dark:ring-opacity-100">
          {showTypes ? renderTypesPanel() : renderMainPanel()}
        </div>
      )}
    </div>
  );
};

export default ItemFilterDropdown;
