import { toSelectedItem, type SelectedItem } from './BulkItemActions';

/*
 * Helper logic to allow drag-and-dropping items from the item list onto a folder (web app and browser extension).
 */

/** The drag data type of dragged items. */
const ITEM_DRAG_TYPE = 'application/x-aliasvault-items';

/** Hovering with a fine pointer, so a desktop: touch devices keep tap and long press for opening and selecting. */
export const ITEM_DRAG_POINTER = '(hover: hover) and (pointer: fine)';

/**
 * Start dragging items.
 * @param dataTransfer - The drag data of the dragstart event
 * @param items - The dragged items
 */
export function startItemDrag(dataTransfer: DataTransfer, items: SelectedItem[]): void {
  dataTransfer.effectAllowed = 'move';
  dataTransfer.setData(ITEM_DRAG_TYPE, JSON.stringify(items.map(toSelectedItem)));
}

/**
 * Whether a drag carries items from the item list; readable while dragging over a target, unlike the data itself.
 * @param dataTransfer - The drag data of the drag event
 * @returns True for a drag of items
 */
export function isItemDrag(dataTransfer: DataTransfer): boolean {
  return dataTransfer.types.includes(ITEM_DRAG_TYPE);
}

/**
 * The items of a drop, or an empty list for anything else.
 * @param dataTransfer - The drag data of the drop event
 * @returns The dropped items
 */
export function readItemDrop(dataTransfer: DataTransfer): SelectedItem[] {
  try {
    const parsed: unknown = JSON.parse(dataTransfer.getData(ITEM_DRAG_TYPE) || '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is SelectedItem => typeof item?.Id === 'string' && typeof item?.ManifestId === 'string').map(toSelectedItem) : [];
  } catch {
    return [];
  }
}
