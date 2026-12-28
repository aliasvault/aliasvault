import { moveAliases, pendingItemMove, type PendingItemMove } from '@aliasvault/client/email/AliasMove';
import { describeBulkMove, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import FolderPickerModal from '@/entrypoints/popup/components/Items/FolderPickerModal';
import MoveItemsDialog from '@/entrypoints/popup/components/Items/MoveItemsDialog';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

/** A move and the folder it goes to. */
type PendingMove = PendingItemMove & { target: FolderRef | null };

/** The items whose target folder is being picked, and the folder the picker starts on. */
type PickingMove = { items: SelectedItem[]; selected: FolderRef | null };

/**
 * What useItemMove returns.
 */
export type ItemMove = {
  /** Open the folder picker to move the items; `selected` is the folder the picker starts on. */
  startMove: (items: SelectedItem[], selected: FolderRef | null) => void;
  /** Move the items into a folder (null for none), asking first when the move changes who can see them. */
  moveTo: (items: SelectedItem[], target: FolderRef | null) => void;
  isMoving: boolean;
  dialogOpen: boolean;
  moveDialogs: React.ReactNode;
};

/**
 * Move items into a folder: pick the folder, confirm when the move enters or leaves a shared folder, then move.
 * @param onMoved - called once the items moved, with where each moved item is now.
 */
export function useItemMove(onMoved: (moved: ItemRef[]) => void): ItemMove {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [picking, setPicking] = useState<PickingMove | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const personalManifestId = dbContext?.sqliteClient?.getPersonalManifestId() ?? null;

  /**
   * Move the items with their aliases into the target folder.
   */
  const performMove = async (move: PendingMove): Promise<void> => {
    if (isMoving) {
      return;
    }
    setIsMoving(true);
    try {
      const error = await moveAliases(input => sendMessage('VAULT_TRANSFER_EMAIL_CLAIM', input), move, t);
      setAliasError(error);
      if (error) {
        return;
      }
      let moved: ItemRef[] = [];
      await executeVaultMutationAsync(async () => {
        moved = await dbContext.sqliteClient!.items.moveMany(move.summary.toMove, move.target);
      });
      setPendingMove(null);
      onMoved(moved);
    } finally {
      setIsMoving(false);
    }
  };

  /**
   * Move the items, confirming first when the move changes who can see them (e.g. from personal to shared).
   */
  const confirmMove = async (items: SelectedItem[], target: FolderRef | null): Promise<void> => {
    const summary = describeBulkMove(items, target, personalManifestId);
    if (summary.toMove.length === 0) {
      return;
    }
    if (summary.toShared || summary.fromShared) {
      const emails = dbContext.sqliteClient?.items.getLoginEmails(summary.crossing) ?? [];
      setAliasError(null);
      setPendingMove({ ...pendingItemMove(summary, emails, (await dbContext.getVaultMetadata())?.privateEmailDomains ?? []), target });
      return;
    }
    await performMove({ summary, target, aliases: [] });
  };

  /**
   * Start the move without waiting for it.
   */
  const moveTo = (items: SelectedItem[], target: FolderRef | null): void => void confirmMove(items, target);

  /**
   * Open the folder picker for the items; stable, so header buttons can use it.
   */
  const startMove = useCallback((items: SelectedItem[], selected: FolderRef | null): void => setPicking({ items, selected }), []);

  const moveDialogs = (
    <>
      {picking && (
        <FolderPickerModal selected={picking.selected} onSelect={target => moveTo(picking.items, target)} onClose={() => setPicking(null)} />
      )}

      {pendingMove && <MoveItemsDialog move={pendingMove} folders={dbContext.sqliteClient?.folders.getAll() ?? []} isWorking={isMoving} error={aliasError} onConfirm={() => void performMove(pendingMove)} onClose={() => setPendingMove(null)} />}
    </>
  );

  return {
    startMove,
    moveTo,
    isMoving,
    dialogOpen: picking !== null || pendingMove !== null,
    moveDialogs,
  };
}
