import { describeBulkMove, type BulkMoveSummary, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { toast } from 'sonner-native';

import { useVaultMutate } from '@/hooks/useVaultMutate';

import { FolderSelectorModal } from '@/components/folders/FolderSelectorModal';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

type UseItemMoveOptions = {
  folders: Folder[];
  personalManifestId: string | null;
  onMoved: (moved: ItemRef[]) => Promise<void>;
};

/**
 * The items to move and the folder the picker marks as the current one.
 */
type MoveRequest = {
  items: SelectedItem[];
  currentFolder: FolderRef | null;
};

/**
 * Move items to a folder: the folder picker, a confirm when the move changes who can see them, then the move itself.
 */
export function useItemMove({ folders, personalManifestId, onMoved }: UseItemMoveOptions): {
  startMove: (items: SelectedItem[], currentFolder: FolderRef | null) => void;
  isMoving: boolean;
  movePickerElement: React.ReactNode;
} {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { showConfirm } = useDialog();
  const { executeVaultMutation } = useVaultMutate();
  const [request, setRequest] = useState<MoveRequest | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  /** The confirm to show once the move picker has closed; iOS drops an alert shown while a modal is still closing. */
  const afterPickerCloseRef = useRef<(() => void) | null>(null);

  /**
   * Open the folder picker for the items.
   */
  const startMove = useCallback((items: SelectedItem[], currentFolder: FolderRef | null): void => {
    setRequest({ items, currentFolder });
    setIsPickerOpen(true);
  }, []);

  /**
   * Move items into the target folder, then show the success message.
   */
  const performMove = async (summary: BulkMoveSummary, target: FolderRef | null): Promise<void> => {
    if (isMoving) {
      return;
    }
    setIsMoving(true);
    try {
      let movedRefs: ItemRef[] = [];
      await executeVaultMutation(async () => {
        movedRefs = await dbContext.sqliteClient!.items.moveMany(summary.toMove, target);
      });
      const moved = summary.toMove.length;
      const folder = target ? folders.find(f => f.Id === target.Id && f.ManifestId === target.ManifestId)?.Name : undefined;
      toast.success(folder ? t('items.selection.movedTo', { count: moved, folder }) : t('items.selection.moved', { count: moved }));
      await onMoved(movedRefs);
    } catch (error) {
      console.error('Moving items failed:', error);
      toast.error(t('common.errors.unknownError'));
    } finally {
      setIsMoving(false);
    }
  };

  /**
   * Handle the folder picked in the move picker: confirm when the move changes who can see the items.
   */
  const pickMoveTarget = (target: FolderRef | null): void => {
    if (!request) {
      return;
    }
    const summary = describeBulkMove(request.items, target, personalManifestId);
    if (summary.toMove.length === 0) {
      return;
    }
    if (!summary.toShared && !summary.fromShared) {
      void performMove(summary, target);
      return;
    }
    const moved = summary.toMove.length;
    const message = [
      summary.toShared ? t('items.selection.moveIntoShared') : null,
      summary.fromShared ? t('items.selection.moveOutOfShared') : null,
    ].filter(Boolean).join('\n\n');
    /**
     * Ask to confirm the move.
     */
    afterPickerCloseRef.current = (): void => showConfirm(t('items.selection.moveTitle', { count: moved }), message, t('items.selection.move'), () => performMove(summary, target));
    if (Platform.OS !== 'ios') {
      runAfterPickerClose();
    }
  };

  /**
   * Run what waits for the move picker to close, once.
   */
  const runAfterPickerClose = (): void => {
    const action = afterPickerCloseRef.current;
    afterPickerCloseRef.current = null;
    action?.();
  };

  const movePickerElement = (
    <FolderSelectorModal
      folders={folders}
      selectedFolder={request?.currentFolder ?? null}
      personalManifestId={personalManifestId}
      onFolderChange={pickMoveTarget}
      isOpen={isPickerOpen}
      onClose={() => setIsPickerOpen(false)}
      onDismiss={runAfterPickerClose}
    />
  );

  return { startMove, isMoving, movePickerElement };
}
