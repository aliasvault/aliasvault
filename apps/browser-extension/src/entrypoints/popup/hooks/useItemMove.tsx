import { describeBulkMove, type BulkMoveSummary, type SelectedItem } from '@aliasvault/client/items/BulkItemActions';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import FolderPickerModal from '@/entrypoints/popup/components/Items/FolderPickerModal';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

/** A move waiting for the user to confirm it. */
type PendingMove = { summary: BulkMoveSummary; target: FolderRef | null };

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
 * @param onMoved - called once the items moved.
 */
export function useItemMove(onMoved: () => void): ItemMove {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { executeVaultMutationAsync } = useVaultMutate();
  const [picking, setPicking] = useState<PickingMove | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const personalManifestId = dbContext?.sqliteClient?.getPersonalManifestId() ?? null;

  /**
   * Move the items into the target folder.
   */
  const performMove = async (move: PendingMove): Promise<void> => {
    if (isMoving) {
      return;
    }
    setIsMoving(true);
    try {
      await executeVaultMutationAsync(async () => {
        await dbContext.sqliteClient!.items.moveMany(move.summary.toMove, move.target);
      });
      setPendingMove(null);
      onMoved();
    } finally {
      setIsMoving(false);
    }
  };

  /**
   * Move the items, confirming first when the move changes who can see them (e.g. from personal to shared).
   */
  const moveTo = (items: SelectedItem[], target: FolderRef | null): void => {
    const summary = describeBulkMove(items, target, personalManifestId);
    if (summary.toMove.length === 0) {
      return;
    }
    if (summary.toShared || summary.fromShared) {
      setPendingMove({ summary, target });
      return;
    }
    void performMove({ summary, target });
  };

  const moveDialogs = (
    <>
      {picking && (
        <FolderPickerModal selected={picking.selected} onSelect={target => moveTo(picking.items, target)} onClose={() => setPicking(null)} />
      )}

      <ConfirmDeleteModal
        isOpen={pendingMove !== null}
        onClose={() => !isMoving && setPendingMove(null)}
        onConfirm={() => pendingMove && void performMove(pendingMove)}
        title={t('items.selection.moveTitle', { count: pendingMove?.summary.toMove.length ?? 0 })}
        warning={pendingMove ? [
          pendingMove.summary.toShared ? t('items.selection.moveIntoShared') : null,
          pendingMove.summary.fromShared ? t('items.selection.moveOutOfShared') : null,
        ].filter(Boolean).join('\n\n') : undefined}
        confirmText={t('items.selection.move')}
        variant="primary"
      />
    </>
  );

  return {
    /**
     * Open the folder picker for the items.
     */
    startMove: (items, selected) => setPicking({ items, selected }),
    moveTo,
    isMoving,
    dialogOpen: picking !== null || pendingMove !== null,
    moveDialogs,
  };
}
