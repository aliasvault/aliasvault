import { FEATURE_FILTERS, ItemFilter, isItemTypeFilter, type ItemFilterCounts, type ItemFilterType } from '@aliasvault/client/items/ItemFilters';
import { ITEM_TYPES, itemTypeTitleKey } from '@aliasvault/client/items/ItemTypeRegistry';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import FolderIcon from '@/entrypoints/popup/components/Folders/FolderIcon';
import Icon from '@/entrypoints/popup/components/Icons/Icon';

/**
 * Filter selection that includes the dedicated "deleted" page as an option too.
 */
export type ItemFilterSelection = ItemFilterType | 'deleted';

type ItemFilterDropdownProps = {
  /** Title shown on the trigger button. */
  title: string;
  /** Count shown next to the title on the trigger. Pass undefined to hide. */
  count?: number;
  /** Set when the title is a folder name, to prefix it with a folder icon. */
  titleFolder?: { isShared: boolean };
  /** Currently active selection used to highlight the matching menu row. */
  activeFilter: ItemFilterSelection;
  /** How many items each filter matches. */
  counts?: ItemFilterCounts;
  /** Number of items currently in the Recently Deleted page (badge). */
  recentlyDeletedCount: number;
  /** Called when the user picks a non-deleted filter. */
  onSelectFilter: (filter: ItemFilterType) => void;
  /** Called when the user picks "Recently deleted". */
  onSelectRecentlyDeleted: () => void;
};

/**
 * Dropdown that switches between item filters and the Recently Deleted page; all items and the item types sit on a second panel.
 */
const ItemFilterDropdown: React.FC<ItemFilterDropdownProps> = ({
  title,
  count,
  titleFolder,
  activeFilter,
  counts,
  recentlyDeletedCount,
  onSelectFilter,
  onSelectRecentlyDeleted,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [showTypes, setShowTypes] = useState(false);
  const activeTypeKey = activeFilter !== 'deleted' && isItemTypeFilter(activeFilter) ? itemTypeTitleKey(activeFilter) : null;
  const isItemsActive = activeFilter === ItemFilter.All || activeTypeKey !== null;

  /** Compose the className for a row, applying the active-state highlight. */
  const itemRowClass = (selected: boolean) : string =>
    `w-full flex items-center gap-2 text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 ${
      selected
        ? 'bg-primary-500/15 dark:bg-primary-900/20 text-primary-900 dark:text-primary-400'
        : 'text-gray-700 dark:text-gray-300'
    }`;

  /** The className of a neutral row icon. */
  const iconClass = (selected: boolean) : string => `w-5 h-5 shrink-0 ${selected ? 'text-primary-500 dark:text-primary-400' : 'text-gray-600 dark:text-gray-400'}`;

  /** The item count at the end of a row; nothing for zero or when counts are not known. */
  const renderCount = (value: number | undefined, selected: boolean) : React.ReactNode => (value ? (
    <span className={`ml-auto pl-3 tabular-nums ${selected ? 'text-primary-500 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400'}`}>{value}</span>
  ) : null);

  /** Open or close the menu, always on the main panel. */
  const toggleOpen = () : void => {
    setShowTypes(false);
    setIsOpen(!isOpen);
  };

  /** Close the menu and notify the parent of the new filter. */
  const handleSelectFilter = (filter: ItemFilterType) : void => {
    setIsOpen(false);
    onSelectFilter(filter);
  };

  /** Close the menu and notify the parent that the user picked Recently Deleted. */
  const handleSelectRecentlyDeleted = () : void => {
    setIsOpen(false);
    onSelectRecentlyDeleted();
  };

  /** The main panel: the items row that opens the type panel, the feature filters and Recently Deleted. */
  const renderMainPanel = () : React.ReactNode => (
    <>
      <button onClick={() => setShowTypes(true)} className={itemRowClass(isItemsActive)}>
        <Icon name="collection" className={iconClass(isItemsActive)} />
        <span>{t('items.title')}</span>
        <span className="ml-auto flex items-center gap-1 pl-3 min-w-0">
          {isItemsActive && <span className="truncate">{activeTypeKey ? t(activeTypeKey) : t('common.all')}</span>}
          <Icon name="chevron-right" className="w-4 h-4 shrink-0 text-gray-400 dark:text-gray-500" />
        </span>
      </button>
      <div className="border-t border-gray-200 dark:border-gray-700" />
      {FEATURE_FILTERS.map(({ filter, icon, titleKey }) => (
        <button key={filter} onClick={() => handleSelectFilter(filter)} className={itemRowClass(activeFilter === filter)}>
          <Icon name={icon} className={iconClass(activeFilter === filter)} />
          <span>{t(titleKey)}</span>
          {renderCount(counts?.[filter], activeFilter === filter)}
        </button>
      ))}
      <div className="border-t border-gray-200 dark:border-gray-700" />
      <button onClick={handleSelectRecentlyDeleted} className={itemRowClass(activeFilter === 'deleted')}>
        <Icon name="trash" className={iconClass(activeFilter === 'deleted')} />
        <span>{t('items.recentlyDeleted.title')}</span>
        {renderCount(recentlyDeletedCount, activeFilter === 'deleted')}
      </button>
    </>
  );

  /** The item type panel: a back row, all items, and one row per type with its icon in the type color. */
  const renderTypesPanel = () : React.ReactNode => (
    <>
      <button
        onClick={() => setShowTypes(false)}
        aria-label={t('common.back')}
        className="w-full flex items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-700"
      >
        <Icon name="chevron-left" className="w-5 h-5 shrink-0 text-gray-600 dark:text-gray-400" />
        <span>{t('items.title')}</span>
      </button>
      <div className="border-t border-gray-200 dark:border-gray-700" />
      <button onClick={() => handleSelectFilter(ItemFilter.All)} className={itemRowClass(activeFilter === ItemFilter.All)}>
        <Icon name="collection" className={iconClass(activeFilter === ItemFilter.All)} />
        <span>{t('common.all')}</span>
        {renderCount(counts?.[ItemFilter.All], activeFilter === ItemFilter.All)}
      </button>
      {ITEM_TYPES.map(({ type, icon, color, titleKey }) => (
        <button key={type} onClick={() => handleSelectFilter(type)} className={itemRowClass(activeFilter === type)}>
          <Icon name={icon} className="w-5 h-5 shrink-0" style={{ color }} />
          <span>{t(titleKey)}</span>
          {renderCount(counts?.[type], activeFilter === type)}
        </button>
      ))}
    </>
  );

  return (
    <div className="relative min-w-0">
      <button
        onClick={toggleOpen}
        className="flex items-center gap-1 text-gray-900 dark:text-white text-xl hover:text-gray-700 dark:hover:text-gray-300 focus:outline-none min-w-0"
      >
        <h2 className="flex items-baseline gap-1.5 min-w-0 overflow-hidden">
          {titleFolder && <FolderIcon isShared={titleFolder.isShared} className="w-4 h-4 self-center text-primary-500 dark:text-primary-400" />}
          <span className="truncate">{title}</span>
          {count !== undefined && (
            <span className="text-sm text-gray-500 dark:text-gray-400 shrink-0">
              ({count})
            </span>
          )}
        </h2>
        <Icon name="chevron-down" className="w-4 h-4 mt-1 shrink-0" />
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute left-0 top-full mt-1 w-72 overflow-hidden bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl ring-1 ring-black/5 dark:ring-white/10 z-20">
            {showTypes ? renderTypesPanel() : renderMainPanel()}
          </div>
        </>
      )}
    </div>
  );
};

export default ItemFilterDropdown;
