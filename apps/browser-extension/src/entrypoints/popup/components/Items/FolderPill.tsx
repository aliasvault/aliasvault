import { isItemDrag, readItemDrop } from '@aliasvault/client/items/ItemDrag';
import React, { useState } from 'react';

import FolderIcon from '@/entrypoints/popup/components/Folders/FolderIcon';

import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

type FolderWithCount = {
  id: string;
  name: string;
  itemCount: number;
};

interface IFolderPillProps {
  folder: FolderWithCount;
  onClick: () => void;
  isActive?: boolean;
  optionId?: string;
  isShared?: boolean;
  onDropItems?: (items: SelectedItem[]) => void;
}

/**
 * FolderPill component
 *
 * Displays a folder as a compact pill/tag that can be clicked to navigate into, and a drop target for items dragged
 * from the list. A folder of a shared manifest gets a small people badge overlaid on the folder icon.
 */
const FolderPill: React.FC<IFolderPillProps> = ({ folder, onClick, isActive = false, optionId, isShared = false, onDropItems }) => {
  const [isDropTarget, setIsDropTarget] = useState(false);

  /**
   * Accept a drag of items from the list (both on enter and over, or the browser does not offer the drop).
   */
  const handleDragOver = (e: React.DragEvent): void => {
    if (!onDropItems || !isItemDrag(e.dataTransfer)) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setIsDropTarget(true);
  };

  /**
   * Move the dropped items into this folder.
   */
  const handleDrop = (e: React.DragEvent): void => {
    setIsDropTarget(false);
    if (!onDropItems || !isItemDrag(e.dataTransfer)) {
      return;
    }
    e.preventDefault();
    const items = readItemDrop(e.dataTransfer);
    if (items.length > 0) {
      onDropItems(items);
    }
  };

  return (
    <button
      id={optionId}
      role="option"
      aria-selected={isActive}
      onClick={onClick}
      onDragEnter={handleDragOver}
      onDragOver={handleDragOver}
      onDragLeave={e => !e.currentTarget.contains(e.relatedTarget as Node | null) && setIsDropTarget(false)}
      onDrop={handleDrop}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500/50 border ${
        isDropTarget
          ? 'bg-primary-50 dark:bg-primary-900/30 border-primary-500 ring-2 ring-primary-500'
          : `bg-white dark:bg-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-600/50 ${isActive ? 'border-primary-500 dark:border-primary-400 ring-2 ring-primary-500/40' : 'border-gray-200 dark:border-gray-600'}`
      }`}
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
  );
};

export default FolderPill;
