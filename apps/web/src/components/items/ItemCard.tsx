import { startItemDrag } from '@aliasvault/client/items/ItemDrag';
import { getItemSubtitle } from '@aliasvault/client/items/ItemTypeRegistry';
import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import ItemContextMenu from '@/components/items/ItemContextMenu';
import ItemIcon from '@/components/items/ItemIcon';
import type { ItemListEntry } from '@/components/items/ItemListEntry';
import { type ContextMenuHandle } from '@/components/shared/ContextMenu';
import Icon from '@/components/shared/Icon';
import SelectCheckbox from '@/components/shared/SelectCheckbox';
import { itemRoute } from '@/utils/ItemRoute';

import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

type ItemCardProps = {
  entry: ItemListEntry;
  onMutated: () => void;
  isSelectionMode: boolean;
  isSelected: boolean;
  onSelect: (range: boolean) => void;
  /** The items a drag of this card moves (this single card or the current selection that its part of if it is selected) */
  getDragItems?: () => SelectedItem[];
};

/**
 * Item card in the grid view.
 */
const ItemCard: React.FC<ItemCardProps> = ({ entry, onMutated, isSelectionMode, isSelected, onSelect, getDragItems }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const menuRef = useRef<ContextMenuHandle>(null);
  const serviceName = entry.service && entry.service.length > 0 ? entry.service : t('items.untitled');
  const subtitle = getItemSubtitle(entry.item);
  const colorClass = isSelected
    ? 'bg-primary-50 border-primary-500 hover:bg-primary-100 dark:bg-primary-900/20 dark:border-primary-500 dark:hover:bg-primary-900/30'
    : 'bg-white border-gray-200 hover:bg-gray-200 dark:border-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700';

  /**
   * Open the item, or toggle selection status when selection mode is active.
   */
  const handleClick = (e: React.MouseEvent): void => {
    if (isSelectionMode || e.metaKey || e.ctrlKey || e.shiftKey) {
      onSelect(isSelectionMode && e.shiftKey);
      return;
    }
    navigate(itemRoute({ Id: entry.id, ManifestId: entry.manifestId }));
  };

  return (
    <div
      onClick={handleClick}
      onContextMenu={(e) => {
        e.preventDefault(); menuRef.current?.open(e.clientX, e.clientY); 
      }}
      className={`credential-card relative group min-w-0 px-3 py-2.5 md:p-4 border rounded-lg shadow-sm cursor-pointer transition-colors duration-200 ${isSelectionMode ? 'select-none pl-10 md:pl-4' : ''} ${colorClass}`}>
      {isSelectionMode && (
        <SelectCheckbox isSelected={isSelected} onSelect={onSelect} className="absolute left-3 top-1/2 -translate-y-1/2 md:left-2.5 md:top-2.5 md:translate-y-0" />
      )}
      <div className="absolute inset-y-0 right-2 flex items-center md:inset-y-auto md:top-[7px] md:right-1.5">
        <ItemContextMenu ref={menuRef} item={{ Id: entry.id, ManifestId: entry.manifestId, FolderId: entry.folderId }} itemName={entry.service} onMutated={onMutated} hideTrigger={isSelectionMode} />
      </div>
      <div draggable={getDragItems !== undefined} onDragStart={getDragItems ? (e): void => startItemDrag(e.dataTransfer, getDragItems()) : undefined} className="flex flex-row items-center gap-3 pr-8 text-left md:flex-col md:gap-0 md:mt-2 md:px-4 md:py-2 md:text-center text-gray-400 rounded">
        <div className="flex-shrink-0 md:mb-2">
          <ItemIcon item={entry.item} altText={serviceName} sizeClass="w-9 h-9 md:w-12 md:h-12" />
        </div>
        <div className="min-w-0 flex-1 md:w-full">
          <div className="flex items-center justify-start md:justify-center gap-1.5 w-full">
            <div className="text-gray-900 dark:text-gray-100 break-words truncate md:max-w-[150px]" title={serviceName}>{serviceName}</div>
            {entry.hasTotp && (
              <Icon name="pin-material" className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400 flex-shrink-0" aria-label={t('items.hasTotp')} />
            )}
            {entry.hasPasskey && (
              <Icon name="key" className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400 flex-shrink-0" aria-label={t('items.hasPasskey')} />
            )}
            {entry.hasAttachment && (
              <Icon name="paper-clip" className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400 flex-shrink-0" aria-label={t('items.hasAttachments')} />
            )}
          </div>
          <div className="text-gray-600 dark:text-gray-400 break-words w-full text-sm truncate" title={subtitle}>{subtitle}</div>
        </div>
      </div>
    </div>
  );
};

export default ItemCard;
