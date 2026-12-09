import { startItemDrag } from '@aliasvault/client/items/ItemDrag';
import { useCallback, useEffect, useRef, useState } from 'react';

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
 * Show a compact chip (icon and name of the grabbed item) under the pointer instead of a snapshot of the card.
 */
function setItemDragImage(e: React.DragEvent<HTMLElement>, label: string): void {
  const chip = document.createElement('div');
  chip.className = 'fixed top-0 -left-[9999px] flex items-center gap-2 max-w-[260px] pl-2 pr-3 py-1.5 rounded-lg border border-primary-500 bg-white text-sm font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-100';

  const icon = e.currentTarget.querySelector('[data-item-icon]')?.cloneNode(true);
  if (icon instanceof HTMLElement) {
    // A copy of the already loaded icon, so it shows at once.
    icon.removeAttribute('loading');
    icon.style.width = '20px';
    icon.style.height = '20px';
    chip.append(icon);
  }

  const name = document.createElement('span');
  name.className = 'truncate';
  name.textContent = label;
  chip.append(name);

  // The browser takes its picture of the chip when dragstart returns, so it can go right after.
  document.body.append(chip);
  e.dataTransfer.setDragImage(chip, 16, chip.offsetHeight / 2);
  window.setTimeout(() => chip.remove(), 0);
}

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
    setItemDragImage(e, label);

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
