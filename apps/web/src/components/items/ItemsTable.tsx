import { scopedKey } from '@aliasvault/client/database/ItemRef';
import React, { useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import ItemContextMenu from '@/components/items/ItemContextMenu';
import ItemIcon from '@/components/items/ItemIcon';
import type { ItemListEntry } from '@/components/items/ItemListEntry';
import { type ContextMenuHandle } from '@/components/shared/ContextMenu';
import SelectCheckbox from '@/components/shared/SelectCheckbox';
import SortableTable, { SortableTableColumn, SortableTableRow, type SortDirection, type TableColumn } from '@/components/shared/SortableTable';
import { useDateDisplay } from '@/context/DisplayFormatContext';
import { itemRoute } from '@/utils/ItemRoute';

const TABLE_COLUMNS: TableColumn[] = [
  { title: 'Service', propertyName: 'Service' },
  { title: 'Username', propertyName: 'Username' },
  { title: 'Email', propertyName: 'Email' },
  { title: 'Created', propertyName: 'CreatedAt' },
  { title: '', sortable: false },
];

type ItemsTableProps = {
  entries: ItemListEntry[];
  sortColumn: string;
  sortDirection: SortDirection;
  onTableSortChanged: (column: string, direction: SortDirection) => void;
  onMutated: () => void;
  isSelectionMode: boolean;
  isSelected: (entry: ItemListEntry) => boolean;
  onSelect: (entry: ItemListEntry, range: boolean) => void;
  onDragStart?: (entry: ItemListEntry, e: React.DragEvent<HTMLElement>) => void;
};

type ItemsTableRowProps = {
  entry: ItemListEntry;
  onMutated: () => void;
  isSelectionMode: boolean;
  isSelected: boolean;
  onSelect: (range: boolean) => void;
  onDragStart?: (e: React.DragEvent<HTMLElement>) => void;
};

/**
 * One table row.
 */
const ItemsTableRow: React.FC<ItemsTableRowProps> = ({ entry, onMutated, isSelectionMode, isSelected, onSelect, onDragStart }) => {
  const navigate = useNavigate();
  const menuRef = useRef<ContextMenuHandle>(null);
  const dates = useDateDisplay();
  const selectedClass = isSelected ? '!bg-primary-500/15 hover:!bg-primary-500/25 dark:!bg-primary-900/20 dark:hover:!bg-primary-900/30' : '';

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
    <SortableTableRow className={`cursor-pointer group ${isSelectionMode ? 'select-none' : ''} ${selectedClass}`} onClick={handleClick} onContextMenu={(e) => menuRef.current?.open(e.clientX, e.clientY)}>
      <SortableTableColumn padding="horizontal">
        <div className="flex items-center space-x-2 py-2" draggable={onDragStart !== undefined} onDragStart={onDragStart}>
          {isSelectionMode && <SelectCheckbox isSelected={isSelected} onSelect={onSelect} className="-mr-1" />}
          <ItemIcon item={entry.item} altText={entry.service ?? ''} sizeClass="w-6 h-6" />
          <span className="font-bold ml-2 truncate">{entry.service}</span>
        </div>
      </SortableTableColumn>
      <SortableTableColumn padding="horizontal">{entry.username}</SortableTableColumn>
      <SortableTableColumn padding="horizontal">{entry.email}</SortableTableColumn>
      <SortableTableColumn padding="horizontal">{dates.date(entry.item.CreatedAt)}</SortableTableColumn>
      <SortableTableColumn padding="none">
        <div className="flex justify-end pr-2">
          <ItemContextMenu ref={menuRef} item={{ Id: entry.id, ManifestId: entry.manifestId, FolderId: entry.folderId }} itemName={entry.service} onMutated={onMutated} onSelect={isSelectionMode ? undefined : (): void => onSelect(false)} hideTrigger={isSelectionMode} />
        </div>
      </SortableTableColumn>
    </SortableTableRow>
  );
};

/**
 * Items in table view.
 */
const ItemsTable: React.FC<ItemsTableProps> = ({ entries, sortColumn, sortDirection, onTableSortChanged, onMutated, isSelectionMode, isSelected, onSelect, onDragStart }) => (
  <SortableTable columns={TABLE_COLUMNS} sortColumn={sortColumn} sortDirection={sortDirection} onSortChanged={onTableSortChanged}>
    {entries.map(entry => (
      <ItemsTableRow key={scopedKey(entry.manifestId, entry.id)} entry={entry} onMutated={onMutated} isSelectionMode={isSelectionMode} isSelected={isSelected(entry)} onSelect={range => onSelect(entry, range)} onDragStart={onDragStart ? (e): void => onDragStart(entry, e) : undefined} />
    ))}
  </SortableTable>
);

export default ItemsTable;
