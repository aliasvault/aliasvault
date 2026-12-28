import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import ContextMenu, { MenuItem, type ContextMenuHandle } from '@/entrypoints/popup/components/ContextMenu';
import FolderIcon from '@/entrypoints/popup/components/Folders/FolderIcon';
import { useItemDropTarget } from '@/entrypoints/popup/hooks/useItemDropTarget';

import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

type FolderWithCount = {
  id: string;
  name: string;
  itemCount: number;
};

interface IFolderPillProps {
  folder: FolderWithCount;
  onClick: () => void;
  menuItems: React.ReactNode;
  isActive?: boolean;
  optionId?: string;
  isShared?: boolean;
  onDropItems?: (items: SelectedItem[]) => void;
  isDragging?: boolean;
  isHighlighted?: boolean;
}

/**
 * FolderPill component
 *
 * Displays a folder as a compact pill/tag that can be clicked to navigate into, with a right-click menu, and a drop target for items dragged
 * from the list. A folder of a shared manifest gets a small people badge overlaid on the folder icon.
 */
const FolderPill: React.FC<IFolderPillProps> = ({ folder, onClick, menuItems, isActive = false, optionId, isShared = false, onDropItems, isDragging = false, isHighlighted = false }) => {
  const { t } = useTranslation();
  const menuRef = useRef<ContextMenuHandle>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const { isDropTarget, dropProps } = useItemDropTarget(onDropItems, isDragging);

  // While dragging, a dashed outline marks the pill as a drop target; the pill under the pointer lights up.
  const colorClass = isDropTarget
    ? 'bg-primary-500/15 dark:bg-primary-900/30 border-primary-500 ring-2 ring-primary-500'
    : isDragging && onDropItems
      ? 'bg-white dark:bg-gray-700/50 border-dashed border-primary-500'
      : `bg-white dark:bg-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-600/50 ${isActive || isHighlighted ? 'border-primary-500 dark:border-primary-400 ring-2 ring-primary-500/40' : 'border-gray-200 dark:border-gray-600'}`;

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

  return (
    <div ref={pillRef} className="inline-flex" role="presentation">
      <button
        id={optionId}
        role="option"
        aria-selected={isActive}
        onClick={onClick}
        onContextMenu={handleContextMenu}
        {...dropProps}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500/50 border ${colorClass}`}
      >
        <FolderIcon isShared={isShared} className="w-3.5 h-3.5 text-primary-500 dark:text-primary-400" />
        <span className="text-gray-700 dark:text-gray-200 font-medium truncate max-w-[120px]">
          {folder.name}
        </span>
        {folder.itemCount > 0 && (
          <span className="text-gray-400 dark:text-gray-500 text-xs mt-0.5">
            {folder.itemCount}
          </span>
        )}
      </button>
      <ContextMenu ref={menuRef}>
        <MenuItem icon="eye" onClick={onClick}>{t('common.open')}</MenuItem>
        {menuItems}
      </ContextMenu>
    </div>
  );
};

export default FolderPill;
