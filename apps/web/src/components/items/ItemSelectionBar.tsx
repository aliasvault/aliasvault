import { countSharedItems, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import { TRASH_RETENTION_DEFAULT_DAYS } from '@aliasvault/models/vault';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import SelectionBar, { SelectionBarButton } from '@/components/shared/SelectionBar';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useItemMove } from '@/hooks/useItemMove';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

type ItemSelectionBarProps = {
  selection: SelectedItem[];
  visibleCount: number;
  currentFolder: FolderRef | null;
  onSelectAll: () => void;
  onClose: () => void;
  onDone: () => void;
};

/**
 * Selection bar of the item list: move and delete the selected items, plus their dialogs.
 */
const ItemSelectionBar: React.FC<ItemSelectionBarProps> = ({ selection, visibleCount, currentFolder, onSelectAll, onClose, onDone }) => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const notifications = useNotifications();
  const { executeVaultMutationAsync } = useVaultMutate();
  const move = useItemMove(onDone);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const isWorking = isDeleting || move.isWorking;
  const personalManifestId = dbContext.sqliteClient?.getPersonalManifestId() ?? null;
  const count = selection.length;
  const sharedCount = countSharedItems(selection, personalManifestId);

  const dialogOpen = showDeleteModal || move.dialogOpen;

  /**
   * Move the selected items to the trash.
   */
  const confirmDelete = async (): Promise<void> => {
    if (isWorking) {
      return;
    }
    setIsDeleting(true);
    try {
      let trashed = 0;
      await executeVaultMutationAsync(async () => {
        trashed = await dbContext.sqliteClient!.items.trashMany(selection.map(item => ({ Id: item.Id, ManifestId: item.ManifestId })));
      });
      notifications.addSuccessMessage(t('items.selection.deleted', { count: trashed }), true);
      setShowDeleteModal(false);
      onDone();
    } catch (error) {
      // Failed push (e.g. server not reachable).
      if (!(error instanceof VaultPushFailedError)) {
        console.error('Bulk item action failed:', error);
        notifications.addErrorMessage(t('common.errorGeneric'), true);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <SelectionBar count={count} visibleCount={visibleCount} onSelectAll={onSelectAll} onClose={onClose} dialogOpen={dialogOpen}>
        <SelectionBarButton id="selection-move" icon="folder" label={t('items.selection.move')} onClick={() => move.pickFolder(selection, currentFolder)} disabled={count === 0 || isWorking} />
        <SelectionBarButton id="selection-delete" icon="trash" label={t('common.delete')} onClick={() => setShowDeleteModal(true)} disabled={count === 0 || isWorking} danger />
      </SelectionBar>

      {move.dialogs}

      <FormModal
        isOpen={showDeleteModal}
        title={t('items.selection.deleteTitle', { count })}
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        confirmButtonClass="bg-red-600 hover:bg-red-700"
        iconBackgroundClass="bg-red-100 dark:bg-red-900/30"
        isLoading={isWorking}
        onConfirm={() => void confirmDelete()}
        onClose={() => !isWorking && setShowDeleteModal(false)}
        icon={(
          <Icon name="exclamation" className="h-6 w-6 text-red-600 dark:text-red-400" />
        )}>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('items.selection.deleteDescription', { days: TRASH_RETENTION_DEFAULT_DAYS })}</p>
        {sharedCount > 0 && (
          <div className="mt-3 flex items-start gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
            <Icon name="exclamation" className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <p>{t('items.selection.deleteShared')}</p>
          </div>
        )}
      </FormModal>
    </>
  );
};

export default ItemSelectionBar;
