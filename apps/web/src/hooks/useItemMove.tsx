import { describeBulkMove, type BulkMoveSummary, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import FolderPickerModal from '@/components/items/FolderPickerModal';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useVaultMutate, VaultPushFailedError } from '@/hooks/useVaultMutate';
import { folderRoute } from '@/utils/ItemRoute';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

/** A move waiting for the user to confirm it. */
type PendingMove = { summary: BulkMoveSummary; target: FolderRef | null };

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
  const [isWorking, setIsWorking] = useState(false);

  /**
   * Move items into the target folder and report it, with a link to that folder.
   */
  const performMove = async (move: PendingMove): Promise<void> => {
    const client = dbContext.sqliteClient;
    if (isWorking || !client) {
      return;
    }
    setIsWorking(true);
    try {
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
  const moveTo = (items: SelectedItem[], target: FolderRef | null): void => {
    const summary = describeBulkMove(items, target, dbContext.sqliteClient?.getPersonalManifestId() ?? null);
    if (summary.toMove.length === 0) {
      return;
    }
    if (summary.toShared || summary.fromShared) {
      setPendingMove({ summary, target });
      return;
    }
    void performMove({ summary, target });
  };

  const dialogs = (
    <>
      {picker && (
        <FolderPickerModal selected={picker.selected} onSelect={target => moveTo(picker.items, target)} onClose={() => setPicker(null)} />
      )}

      <FormModal
        isOpen={pendingMove !== null}
        title={t('items.selection.moveTitle', { count: pendingMove?.summary.toMove.length ?? 0 })}
        confirmText={t('items.selection.move')}
        cancelText={t('common.cancel')}
        isLoading={isWorking}
        onConfirm={() => pendingMove && void performMove(pendingMove)}
        onClose={() => !isWorking && setPendingMove(null)}
        iconBackgroundClass="bg-amber-100 dark:bg-amber-900/30"
        icon={(
          <Icon name="exclamation" className="h-6 w-6 text-amber-600 dark:text-amber-400" />
        )}>
        <div className="space-y-2 text-sm text-gray-500 dark:text-gray-400">
          {pendingMove?.summary.toShared && (
            <p>{t('items.selection.moveIntoShared')}</p>
          )}
          {pendingMove?.summary.fromShared && (
            <p>{t('items.selection.moveOutOfShared')}</p>
          )}
        </div>
      </FormModal>
    </>
  );

  /**
   * Open the folder picker for the items.
   */
  const pickFolder = (items: SelectedItem[], selected: FolderRef | null): void => setPicker({ items, selected });

  return { pickFolder, moveTo, isWorking, dialogOpen: picker !== null || pendingMove !== null, dialogs };
}
