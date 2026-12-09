import { isItemDrag, readItemDrop } from '@aliasvault/client/items/ItemDrag';
import React, { useState } from 'react';

import FolderIcon from '@/components/folders/FolderIcon';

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
  onDropItems?: (items: SelectedItem[]) => void;
};

/**
 * Clickable folder pill, and a drop target for items dragged from the list.
 */
const FolderPill: React.FC<FolderPillProps> = ({ folder, onClick, onDropItems }) => {
  const [isDropTarget, setIsDropTarget] = useState(false);

  /**
   * Accept a drag of items from the list.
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

  const colorClass = isDropTarget
    ? 'bg-primary-50 border-primary-500 ring-2 ring-primary-500 dark:bg-primary-900/30'
    : 'bg-white dark:bg-gray-700/50 border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600/50 hover:border-gray-300 dark:hover:border-gray-500';

  return (
    <button onClick={onClick} onDragEnter={handleDragOver} onDragOver={handleDragOver} onDragLeave={e => !e.currentTarget.contains(e.relatedTarget as Node | null) && setIsDropTarget(false)} onDrop={handleDrop} data-folder-pill={folder.id} className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-lg border transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-1 dark:focus:ring-offset-gray-800 ${colorClass}`}>
      <FolderIcon isShared={folder.isShared} className="w-4 h-4 text-primary-500" badgeClassName="bg-white dark:bg-gray-700 ring-gray-200 dark:ring-gray-600" />
      <span className="text-gray-700 dark:text-gray-300 truncate max-w-[150px]" title={folder.name}>{folder.name}</span>
      <span className="text-gray-400 dark:text-gray-500 text-xs mt-px">{folder.itemCount}</span>
    </button>
  );
};

export default FolderPill;
