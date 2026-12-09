import { setItemDragImage } from '@aliasvault/client/items/ItemDrag';
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

/**
 * The chip under the pointer while dragging items: the icon and name of the grabbed item.
 */
const ItemDragChip: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center gap-2 max-w-[260px] pl-2 pr-3 py-1.5 rounded-lg border border-primary-500 bg-white text-sm font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-100">
    {/* Filled with a copy of the item's icon when the drag starts. */}
    <span data-drag-icon="" className="w-5 h-5 flex-shrink-0" />
    <span className="truncate">{label}</span>
  </div>
);

/**
 * Show the chip as the drag image when dragging starts.
 */
export function showItemDragChip(e: React.DragEvent<HTMLElement>, label: string): void {
  const container = document.createElement('div');
  const root = createRoot(container);
  flushSync(() => root.render(<ItemDragChip label={label} />));
  setItemDragImage(e.dataTransfer, container, e.currentTarget);
  window.setTimeout(() => root.unmount(), 0);
}
