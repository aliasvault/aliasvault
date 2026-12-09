import { startItemDrag } from '@aliasvault/client/items/ItemDrag';
import { useCallback, useEffect, useRef, useState } from 'react';

import { showItemDragChip } from '@/components/items/ItemDragChip';

import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import type React from 'react';

/**
 * A drag of items from the list, as the list renders it.
 */
export type ItemDrag = {
  /** Whether items are being dragged right now. */
  isDragging: boolean;
  /** Start dragging the items from a card or table row; `label` is the name of the grabbed item. */
  start: (e: React.DragEvent<HTMLElement>, items: SelectedItem[], label: string) => void;
};

/**
 * Drag items from the list onto a folder: sets the drag data and drag image, and tracks the drag until it ends, so the
 * list can mark the folders that take the items.
 */
export function useItemDrag(): ItemDrag {
  const [isDragging, setIsDragging] = useState(false);
  const endRef = useRef<(() => void) | null>(null);

  useEffect(() => (): void => endRef.current?.(), []);

  const start = useCallback((e: React.DragEvent<HTMLElement>, items: SelectedItem[], label: string): void => {
    endRef.current?.();
    startItemDrag(e.dataTransfer, items);
    showItemDragChip(e, label);

    // Changing the page during dragstart can cancel the drag in Chrome, so the folders are marked a tick later.
    const timer = window.setTimeout(() => setIsDragging(true), 0);

    /**
     * End the drag on a drop anywhere or when the drag stops (dropped elsewhere or cancelled with Escape).
     */
    const end = (): void => {
      window.clearTimeout(timer);
      document.removeEventListener('dragend', end, true);
      document.removeEventListener('drop', end, true);
      endRef.current = null;
      setIsDragging(false);
    };
    document.addEventListener('dragend', end, true);
    document.addEventListener('drop', end, true);
    endRef.current = end;
  }, []);

  return { isDragging, start };
}
