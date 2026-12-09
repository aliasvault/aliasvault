import { countSharedItems, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import { TRASH_RETENTION_DEFAULT_DAYS } from '@aliasvault/models/vault';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner-native';

import { useItemMove } from '@/hooks/useItemMove';
import { useVaultMutate } from '@/hooks/useVaultMutate';

import { SelectionBar, SelectionBarButton } from '@/components/common/SelectionBar';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

type ItemSelectionBarProps = {
  selection: SelectedItem[];
  visibleCount: number;
  folders: Folder[];
  personalManifestId: string | null;
  currentFolder: FolderRef | null;
  onSelectAll: () => void;
  onClose: () => void;
  onDone: () => Promise<void>;
};

/**
 * Selection bar of the item list: move and delete the selected items, plus their dialogs.
 */
export function ItemSelectionBar({ selection, visibleCount, folders, personalManifestId, currentFolder, onSelectAll, onClose, onDone }: ItemSelectionBarProps): React.ReactNode {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { showConfirm } = useDialog();
  const { executeVaultMutation } = useVaultMutate();
  const { startMove, isMoving, movePickerElement } = useItemMove({ folders, personalManifestId, onMoved: onDone });
  const [isDeleting, setIsDeleting] = useState(false);
  const isWorking = isMoving || isDeleting;
  const count = selection.length;

  /**
   * Move the selected items to the trash, then show the success message.
   */
  const performDelete = async (): Promise<void> => {
    if (isWorking) {
      return;
    }
    setIsDeleting(true);
    try {
      let trashed = 0;
      await executeVaultMutation(async () => {
        trashed = await dbContext.sqliteClient!.items.trashMany(selection.map(item => ({ Id: item.Id, ManifestId: item.ManifestId })));
      });
      toast.success(t('items.selection.deleted', { count: trashed }));
      await onDone();
    } catch (error) {
      console.error('Bulk item delete failed:', error);
      toast.error(t('common.errors.unknownError'));
    } finally {
      setIsDeleting(false);
    }
  };

  /**
   * Ask to move the selected items to the trash.
   */
  const confirmDelete = (): void => {
    const sharedCount = countSharedItems(selection, personalManifestId);
    const description = t('items.selection.deleteDescription', { days: TRASH_RETENTION_DEFAULT_DAYS });
    const message = sharedCount > 0 ? `${description}\n\n${t('items.selection.deleteShared')}` : description;
    showConfirm(t('items.selection.deleteTitle', { count }), message, t('common.delete'), performDelete, { confirmStyle: 'destructive' });
  };

  return (
    <>
      <SelectionBar count={count} visibleCount={visibleCount} onSelectAll={onSelectAll} onClose={onClose}>
        <SelectionBarButton icon="drive-file-move" label={t('items.selection.move')} onPress={() => startMove(selection, currentFolder)} disabled={count === 0 || isWorking} testID="selection-move" />
        <SelectionBarButton icon="delete" label={t('common.delete')} onPress={confirmDelete} disabled={count === 0 || isWorking} danger testID="selection-delete" />
      </SelectionBar>
      {movePickerElement}
    </>
  );
}
