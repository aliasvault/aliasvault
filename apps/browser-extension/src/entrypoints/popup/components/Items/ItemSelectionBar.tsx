import { countSharedItems, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import { TRASH_RETENTION_DEFAULT_DAYS } from '@aliasvault/models/vault';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import SelectionBar, { SelectionBarButton } from '@/entrypoints/popup/components/SelectionBar';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useItemMove } from '@/entrypoints/popup/hooks/useItemMove';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

type ItemSelectionBarProps = {
  selection: SelectedItem[];
  visibleCount: number;
  currentFolder: FolderRef | null;
  onSelectAll: () => void;
  onClose: () => void;
  onDone: () => void;
  onDialogOpenChange: (isOpen: boolean) => void;
};

/**
 * Selection bar of the item list: move and delete the selected items, plus their dialogs.
 */
const ItemSelectionBar: React.FC<ItemSelectionBarProps> = ({ selection, visibleCount, currentFolder, onSelectAll, onClose, onDone, onDialogOpenChange }) => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { executeVaultMutationAsync } = useVaultMutate();
  const { startMove, isMoving, dialogOpen: moveDialogOpen, moveDialogs } = useItemMove(onDone);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const personalManifestId = dbContext?.sqliteClient?.getPersonalManifestId() ?? null;
  const count = selection.length;
  const sharedCount = countSharedItems(selection, personalManifestId);
  const isWorking = isDeleting || isMoving;

  const dialogOpen = moveDialogOpen || showDeleteModal;

  /**
   * Move the selected items to the trash, then close the dialog and leave selection mode.
   */
  const confirmDelete = async (): Promise<void> => {
    if (isWorking) {
      return;
    }
    setIsDeleting(true);
    try {
      await executeVaultMutationAsync(async () => {
        await dbContext.sqliteClient!.items.trashMany(selection.map(item => ({ Id: item.Id, ManifestId: item.ManifestId })));
      });
      setShowDeleteModal(false);
      onDone();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <SelectionBar count={count} visibleCount={visibleCount} onSelectAll={onSelectAll} onClose={onClose} dialogOpen={dialogOpen} onDialogOpenChange={onDialogOpenChange}>
        <SelectionBarButton id="selection-move" icon="folder" label={t('items.selection.move')} onClick={() => startMove(selection, currentFolder)} disabled={count === 0 || isWorking} />
        <SelectionBarButton id="selection-delete" icon="trash" label={t('common.delete')} onClick={() => setShowDeleteModal(true)} disabled={count === 0 || isWorking} danger />
      </SelectionBar>

      {moveDialogs}

      <ConfirmDeleteModal
        isOpen={showDeleteModal}
        onClose={() => !isWorking && setShowDeleteModal(false)}
        onConfirm={() => void confirmDelete()}
        title={t('items.selection.deleteTitle', { count })}
        message={t('items.selection.deleteDescription', { days: TRASH_RETENTION_DEFAULT_DAYS })}
        warning={sharedCount > 0 ? t('items.selection.deleteShared') : undefined}
        confirmText={t('common.delete')}
      />
    </>
  );
};

export default ItemSelectionBar;
