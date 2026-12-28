import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import FolderIcon from '@/components/folders/FolderIcon';
import ContextMenu, { MenuItem, type ContextMenuHandle } from '@/components/shared/ContextMenu';
import { useItemDropTarget } from '@/hooks/useItemDropTarget';

import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

/**
 * A folder with the number of items it (recursively) holds.
 */
export type FolderWithCount = {
  id: string;
  manifestId: string;
  name: string;
  parentFolderId: string | null;
  itemCount: number;
  isShared: boolean;
};

type FolderPillProps = {
  folder: FolderWithCount;
  onClick: () => void;
  menuItems: React.ReactNode;
  onDropItems?: (items: SelectedItem[]) => void;
  isDragging?: boolean;
  isHighlighted?: boolean;
};

/**
 * Clickable folder pill with a right-click menu, and a drop target for items dragged from the list.
 */
const FolderPill: React.FC<FolderPillProps> = ({ folder, onClick, menuItems, onDropItems, isDragging = false, isHighlighted = false }) => {
  const { t } = useTranslation();
  const menuRef = useRef<ContextMenuHandle>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const { isDropTarget, dropProps } = useItemDropTarget(onDropItems, isDragging);

  /**
   * Scroll the pill into view when it gets highlighted.
   */
  useEffect(() => {
    if (isHighlighted) {
      pillRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isHighlighted]);

  /**
   * Open the folder menu at the cursor.
   */
  const handleContextMenu = (e: React.MouseEvent): void => {
    e.preventDefault();
    menuRef.current?.open(e.clientX, e.clientY);
  };

  // While dragging, a dashed outline marks the pill as a drop target; the pill under the pointer lights up.
  const colorClass = isDropTarget
    ? 'scale-105 bg-primary-500/15 border-primary-500 ring-2 ring-primary-500 dark:bg-primary-900/30'
    : isDragging && onDropItems
      ? 'bg-white border-dashed border-primary-500 dark:bg-gray-700/50'
      : `bg-white dark:bg-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-600/50 ${isHighlighted ? 'border-primary-500 dark:border-primary-400 ring-2 ring-primary-500/40' : 'border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500'}`;

  return (
    <div ref={pillRef} className="inline-flex">
      <button onClick={onClick} onContextMenu={handleContextMenu} {...dropProps} data-folder-pill={folder.id} className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-lg border transition duration-150 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-1 dark:focus:ring-offset-gray-800 ${colorClass}`}>
        <FolderIcon isShared={folder.isShared} className="w-4 h-4 text-primary-500" badgeClassName="bg-white dark:bg-gray-700 ring-gray-200 dark:ring-gray-600" />
        <span className="text-gray-700 dark:text-gray-300 truncate max-w-[150px]" title={folder.name}>{folder.name}</span>
        <span className="text-gray-400 dark:text-gray-500 text-xs mt-px">{folder.itemCount}</span>
      </button>
      <ContextMenu ref={menuRef}>
        <MenuItem icon="eye" onClick={onClick}>{t('common.open')}</MenuItem>
        {menuItems}
      </ContextMenu>
    </div>
  );
};

export default FolderPill;
