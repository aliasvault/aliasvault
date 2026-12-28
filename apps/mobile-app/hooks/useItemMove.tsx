import { moveAliases, pendingItemMove, type PendingItemMove } from '@aliasvault/client/email/AliasMove';
import { describeBulkMove, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner-native';

import { useVaultMutate } from '@/hooks/useVaultMutate';

import { useAfterTaskSheetDismiss } from '@/components/common/TaskSheet';
import { FolderSelectorModal } from '@/components/folders/FolderSelectorModal';
import { MoveItemsDialog } from '@/components/items/MoveItemsDialog';
import { useDb } from '@/context/DbContext';
import { EngineOperations } from '@/utils/EngineOperations';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

/** A move and the folder it goes to. */
type PendingMove = PendingItemMove & { target: FolderRef | null };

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
  const { executeVaultMutation } = useVaultMutate();
  const [request, setRequest] = useState<MoveRequest | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const { runAfterDismiss, onDismiss } = useAfterTaskSheetDismiss();

  /**
   * Open the folder picker for the items.
   */
  const startMove = useCallback((items: SelectedItem[], currentFolder: FolderRef | null): void => {
    setRequest({ items, currentFolder });
    setIsPickerOpen(true);
  }, []);

  /**
   * Move items with their aliases into the target folder, then show the success message.
   */
  const performMove = async (move: PendingMove): Promise<void> => {
    const { summary, target } = move;
    if (isMoving) {
      return;
    }
    setIsMoving(true);
    try {
      const aliasError = await moveAliases(EngineOperations.transferEmailClaim, move, t);
      if (aliasError) {
        toast.error(aliasError);
        return;
      }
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
   * Ask to confirm the move.
   */
  const confirmMove = async (summary: PendingMove['summary'], target: FolderRef | null): Promise<void> => {
    const client = dbContext.sqliteClient!;
    const emails = await client.items.getLoginEmails(summary.crossing);
    setPendingMove({ ...pendingItemMove(summary, emails, (await client.getVaultMetadata().catch(() => null))?.privateEmailDomains ?? []), target });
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
      void performMove({ summary, target, aliases: [] });
      return;
    }
    runAfterDismiss(() => void confirmMove(summary, target));
  };

  const movePickerElement = (
    <>
      <FolderSelectorModal
        folders={folders}
        selectedFolder={request?.currentFolder ?? null}
        personalManifestId={personalManifestId}
        onFolderChange={pickMoveTarget}
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onDismiss={onDismiss}
      />
      <MoveItemsDialog move={pendingMove} folders={folders} onConfirm={() => pendingMove && void performMove(pendingMove)} onClose={() => setPendingMove(null)} />
    </>
  );

  return { startMove, isMoving, movePickerElement };
}
