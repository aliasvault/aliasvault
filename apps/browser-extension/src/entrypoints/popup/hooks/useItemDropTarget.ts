import { isItemDrag, readItemDrop } from '@aliasvault/client/items/ItemDrag';
import React, { useEffect, useState } from 'react';

import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

/**
 * What an element needs to take items dragged from the list.
 */
export type ItemDropTarget = {
  /** Whether dragged items are over the element right now. */
  isDropTarget: boolean;
  dropProps: Pick<React.HTMLAttributes<HTMLElement>, 'onDragEnter' | 'onDragOver' | 'onDragLeave' | 'onDrop'>;
};

/**
 * Make an element a drop target for items dragged from the list.
 * @param onDropItems - Called with the dropped items; without it the element takes no drops
 * @param isDragging - Whether items are being dragged anywhere on the page
 */
export function useItemDropTarget(onDropItems: ((items: SelectedItem[]) => void) | undefined, isDragging: boolean): ItemDropTarget {
  const [isDropTarget, setIsDropTarget] = useState(false);

  // A drag that ends without leaving the element (e.g. cancelled with Escape) leaves no dragleave behind.
  useEffect(() => {
    if (!isDragging) {
      setIsDropTarget(false);
    }
  }, [isDragging]);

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
   * Stop highlighting once the drag leaves the element itself, not one of its children.
   */
  const handleDragLeave = (e: React.DragEvent): void => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDropTarget(false);
    }
  };

  /**
   * Hand over the dropped items.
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

  return { isDropTarget, dropProps: { onDragEnter: handleDragOver, onDragOver: handleDragOver, onDragLeave: handleDragLeave, onDrop: handleDrop } };
}
