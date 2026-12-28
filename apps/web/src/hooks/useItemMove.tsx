import { moveAliases, pendingItemMove, type PendingItemMove } from '@aliasvault/client/email/AliasMove';
import { describeBulkMove, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import FolderPickerModal from '@/components/items/FolderPickerModal';
import MoveItemsDialog from '@/components/items/MoveItemsDialog';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';
import { folderRoute } from '@/utils/ItemRoute';
import { vaultStore } from '@/vault/VaultStore';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

/** A move and the folder it goes to. */
type PendingMove = PendingItemMove & { target: FolderRef | null };

/**
 * The move flow of the item list, shared by the selection bar, the item menu and dropping items on a folder.
 */
export type ItemMove = {
  /** Open the folder picker to move the items; `selected` is the folder the picker starts on. */
  pickFolder: (items: SelectedItem[], selected: FolderRef | null) => void;
  /** Move the items into a folder (null for none/root), asking first when the move changes who can see them (shared folders). */
  moveTo: (items: SelectedItem[], target: FolderRef | null) => void;
  isWorking: boolean;
  dialogOpen: boolean;
  /** The folder picker and the confirm dialog, to render where the hook is used. */
  dialogs: React.ReactNode;
};

/**
 * Move items into a folder: confirm a move into or out of a shared folder, move them and report it.
 * @param onMoved - Called after a move with where each moved item is now, to refresh the list
 */
export function useItemMove(onMoved: (moved: ItemRef[]) => void): ItemMove {
  const { t } = useTranslation();
  const dbContext = useDb();
  const notifications = useNotifications();
  const navigate = useNavigate();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [picker, setPicker] = useState<{ items: SelectedItem[]; selected: FolderRef | null } | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [aliasError, setAliasError] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);

  /**
   * Move items with their aliases into the target folder and report it, with a link to that folder.
   */
  const performMove = async (move: PendingMove): Promise<void> => {
    const client = dbContext.sqliteClient;
    if (isWorking || !client) {
      return;
    }
    setIsWorking(true);
    try {
      const refused = await moveAliases(vaultStore.transferEmailClaim, move, t);
      setAliasError(refused);
      if (refused) {
        return;
      }
      let moved: ItemRef[] = [];
      await executeVaultMutationAsync(async () => {
        moved = await client.items.moveMany(move.summary.toMove, move.target);
      });
      const count = move.summary.toMove.length;
      const target = move.target;
      const folder = target ? client.folders.getAll().find(f => f.Id === target.Id && f.ManifestId === target.ManifestId)?.Name : undefined;
      if (target && folder) {
        /**
         * Go to the folder the items moved into.
         */
        const openFolder = (): void => {
          void navigate(folderRoute(target));
        };
        notifications.addSuccessMessage(t('items.selection.movedTo', { count, folder }), true, { text: folder, onClick: openFolder });
      } else {
        notifications.addSuccessMessage(t('items.selection.moved', { count }), true);
      }
      setPendingMove(null);
      onMoved(moved);
    } catch (error) {
      // The error shows on the page, which the dialog would cover.
      setPendingMove(null);
      // Failed push (e.g. server not reachable).
      if (!(error instanceof VaultPushFailedError)) {
        console.error('Moving items failed:', error);
        notifications.addErrorMessage(t('common.errorGeneric'), true);
      }
    } finally {
      setIsWorking(false);
    }
  };

  /**
   * Move the items, confirming first when the move changes ownership/access (e.g. from personal to shared).
   */
  const confirmMove = async (items: SelectedItem[], target: FolderRef | null): Promise<void> => {
    const summary = describeBulkMove(items, target, dbContext.sqliteClient?.getPersonalManifestId() ?? null);
    if (summary.toMove.length === 0) {
      return;
    }
    if (summary.toShared || summary.fromShared) {
      const emails = dbContext.sqliteClient?.items.getLoginEmails(summary.crossing) ?? [];
      setAliasError(null);
      setPendingMove({ ...pendingItemMove(summary, emails, (await vaultStore.getVaultMetadata())?.privateEmailDomains ?? []), target });
      return;
    }
    await performMove({ summary, target, aliases: [] });
  };

  /**
   * Start the move without waiting for it.
   */
  const moveTo = (items: SelectedItem[], target: FolderRef | null): void => void confirmMove(items, target);

  const dialogs = (
    <>
      {picker && (
        <FolderPickerModal selected={picker.selected} onSelect={target => moveTo(picker.items, target)} onClose={() => setPicker(null)} />
      )}

      {pendingMove && <MoveItemsDialog move={pendingMove} folders={dbContext.sqliteClient?.folders.getAll() ?? []} isWorking={isWorking} error={aliasError} onConfirm={() => void performMove(pendingMove)} onClose={() => setPendingMove(null)} />}
    </>
  );

  /**
   * Open the folder picker for the items.
   */
  const pickFolder = (items: SelectedItem[], selected: FolderRef | null): void => setPicker({ items, selected });

  return { pickFolder, moveTo, isWorking, dialogOpen: picker !== null || pendingMove !== null, dialogs };
}
