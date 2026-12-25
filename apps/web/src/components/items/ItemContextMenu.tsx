import React, { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import ContextMenu, { MenuItem, type ContextMenuHandle } from '@/components/shared/ContextMenu';
import Icon from '@/components/shared/Icon';
import { useItemActions } from '@/hooks/useItemActions';
import { itemRoute } from '@/utils/ItemRoute';

import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

type ItemContextMenuProps = {
  /** The item, with the folder it is in. */
  item: SelectedItem;
  itemName: string | null;
  onMutated: () => void;
  onSelect?: () => void;
  hideTrigger?: boolean;
};

/**
 * Context menu of an item (right-click or its ••• button) with edit, duplicate, move, merge, select and delete.
 */
const ItemContextMenu = forwardRef<ContextMenuHandle, ItemContextMenuProps>(({ item, itemName, onMutated, onSelect, hideTrigger = false }, ref) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const actions = useItemActions(item, itemName, {
    onDuplicated: onMutated,
    onMoved: onMutated,
    /**
     * Refresh the list and open the merged item.
     */
    onMerged: target => {
      onMutated();
      void navigate(itemRoute(target));
    },
    onDeleted: onMutated,
    onSelect,
  });

  return (
    <div className="flex" onClick={(e) => e.stopPropagation()}>
      <ContextMenu ref={ref} renderTrigger={({ ref: triggerRef, isOpen, onClick }) => (
        <button
          ref={triggerRef}
          type="button"
          onClick={onClick}
          aria-label={t('items.contextMenu.title')}
          aria-haspopup="menu"
          className={`${hideTrigger ? 'hidden' : ''} px-0.5 py-1 rounded text-gray-400 transition-opacity ${isOpen ? 'opacity-100' : 'opacity-0'} group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-primary-500`}>
          <Icon name="dots-vertical-narrow" className="w-2 h-4" />
        </button>
      )}>
        <MenuItem icon="eye" onClick={() => navigate(itemRoute(item))}>{t('common.open')}</MenuItem>
        <MenuItem icon="pencil-alt" onClick={() => navigate(itemRoute(item, true))}>{t('common.edit')}</MenuItem>
        {actions.menuItems}
      </ContextMenu>

      {actions.dialogs}
    </div>
  );
});

ItemContextMenu.displayName = 'ItemContextMenu';

export default ItemContextMenu;
