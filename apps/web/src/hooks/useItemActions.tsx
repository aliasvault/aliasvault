import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import DeleteItemModal from '@/components/items/DeleteItemModal';
import ItemMergeModal from '@/components/items/ItemMergeModal';
import { MenuItem, MenuSeparator } from '@/components/shared/ContextMenu';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useItemMove } from '@/hooks/useItemMove';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { SelectedItem } from '@aliasvault/client/items/BulkItemActions';

/** What to do after each action. */
export type ItemActionCallbacks = {
  onDuplicated: (copy: ItemRef) => void;
  onMoved: (moved: ItemRef) => void;
  onMerged: (target: ItemRef) => void;
  onDeleted?: () => void;
  /** Start selecting items in the list with this one; without it the menu has no "Select". */
  onSelect?: () => void;
};

/**
 * The menu entries and dialogs of an item's actions.
 */
export type ItemActions = {
  menuItems: React.ReactNode;
  dialogs: React.ReactNode;
  confirmDelete: () => void;
};

/**
 * Duplicate, move, merge and delete one item, shared by the item list menu and the item view menu.
 * @param item - The item, with the folder it is in
 * @param itemName - The name shown in the delete confirmation
 * @param callbacks - What to do after each action
 */
export function useItemActions(item: SelectedItem, itemName: string | null, callbacks: ItemActionCallbacks): ItemActions {
  const { t } = useTranslation();
  const dbContext = useDb();
  const notifications = useNotifications();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  const move = useItemMove(moved => moved[0] && callbacks.onMoved(moved[0]));

  /**
   * Duplicate the item.
   */
  const duplicateItem = async (): Promise<void> => {
    if (isDuplicating || !dbContext.sqliteClient) {
      return;
    }
    setIsDuplicating(true);
    try {
      let copy: ItemRef | null = null;
      await executeVaultMutationAsync(async () => {
        copy = await dbContext.sqliteClient!.items.duplicate(item);
      });
      notifications.addSuccessMessage(t('common.duplicateSuccessMessage'), true);
      if (copy) {
        callbacks.onDuplicated(copy);
      }
    } catch (error) {
      console.error('Failed to duplicate item:', error);
      // Failed push (e.g. server not reachable).
      if (!(error instanceof VaultPushFailedError)) {
        notifications.addErrorMessage(t('common.duplicateErrorMessage'), true);
      }
    } finally {
      setIsDuplicating(false);
    }
  };

  const menuItems = (
    <>
      <MenuItem icon="document-duplicate" onClick={() => void duplicateItem()}>{t('common.duplicate')}</MenuItem>
      <MenuItem id="item-menu-move" icon="folder" onClick={() => move.pickFolder([item], item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null)}>{t('items.selection.move')}</MenuItem>
      <MenuItem id="item-menu-merge" icon="merge" onClick={() => setShowMerge(true)}>{t('items.merge.action')}</MenuItem>
      {callbacks.onSelect && <MenuItem id="item-menu-select" icon="check-circle" onClick={callbacks.onSelect}>{t('common.select')}</MenuItem>}
      <MenuSeparator />
      <MenuItem id="item-menu-delete" danger icon="trash" onClick={() => setShowDeleteModal(true)}>{t('common.delete')}</MenuItem>
    </>
  );

  const dialogs = (
    <>
      {move.dialogs}

      {showMerge && (
        <ItemMergeModal
          item={item}
          onClose={() => setShowMerge(false)}
          onMerged={target => {
            setShowMerge(false);
            callbacks.onMerged(target);
          }}
        />
      )}

      <DeleteItemModal isOpen={showDeleteModal} item={item} itemName={itemName} onClose={() => setShowDeleteModal(false)} onDeleted={callbacks.onDeleted} />
    </>
  );

  /**
   * Open the delete confirmation.
   */
  const confirmDelete = (): void => setShowDeleteModal(true);

  return { menuItems, dialogs, confirmDelete };
}
