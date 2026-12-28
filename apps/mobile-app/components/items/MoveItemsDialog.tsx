import { MAX_LISTED_ALIASES } from '@aliasvault/client/email/AliasMove';
import { sharedFolderName } from '@aliasvault/client/email/AliasOwner';
import { withAliasNotice } from '@aliasvault/client/email/FolderAliases';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { ConfirmCheckbox } from '@/components/common/ConfirmCheckbox';
import { TaskSheet, useAfterTaskSheetDismiss } from '@/components/common/TaskSheet';

import type { Folder } from '@aliasvault/client/database/repositories/FolderRepository';
import type { PendingItemMove } from '@aliasvault/client/email/AliasMove';

type MoveItemsDialogProps = {
  /** The move to confirm; the sheet is open while there is one. */
  move: PendingItemMove | null;
  folders: Folder[];
  /** Called once the sheet is gone. */
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * Confirms a move into or out of a shared folder: who can see the items, and the email aliases that move along.
 * Other platform implementations: MoveItemsDialog.tsx (web, browser extension).
 */
export function MoveItemsDialog({ move, folders, onConfirm, onClose }: MoveItemsDialogProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const [isAccepted, setIsAccepted] = useState(false);
  const { runAfterDismiss, onDismiss } = useAfterTaskSheetDismiss();
  const aliases = move?.aliases ?? [];
  const toShared = move?.summary.toShared ?? false;

  useEffect(() => {
    if (move) {
      setIsAccepted(false);
    }
  }, [move]);

  /**
   * Close the sheet, then run the move.
   */
  const confirm = (): void => {
    runAfterDismiss(onConfirm);
    onClose();
  };

  const styles = StyleSheet.create({
    aliasText: { color: colors.text, fontSize: 15, marginTop: 4 },
    bodyText: { color: colors.textMuted, fontSize: 15, marginTop: 8 },
  });

  return (
    <TaskSheet
      isOpen={move !== null}
      onClose={onClose}
      onDismiss={onDismiss}
      title={t('items.selection.moveTitle', { count: move?.summary.toMove.length ?? 0 })}
      primaryAction={{ label: t('items.selection.move'), onPress: confirm, disabled: toShared && !isAccepted }}
      scrollable
      testID="move-items-sheet"
    >
      {move?.summary.fromShared && <Text style={styles.bodyText}>{t('items.selection.moveOutOfShared')}</Text>}
      {aliases.length > 0 && <Text style={styles.bodyText}>{t('sharing.aliasOwner.moveAlong')}</Text>}
      {aliases.slice(0, MAX_LISTED_ALIASES).map(alias => <Text key={`${alias.sourceManifestId}|${alias.address}`} style={styles.aliasText}>{alias.address}</Text>)}
      {aliases.length > MAX_LISTED_ALIASES && <Text style={styles.bodyText}>{t('common.moreCount', { count: aliases.length - MAX_LISTED_ALIASES })}</Text>}
      {toShared && <ConfirmCheckbox isChecked={isAccepted} label={withAliasNotice(t('sharing.acceptFullAccess', { folder: sharedFolderName(folders, move?.summary.targetManifestId ?? '', t) }), 'sharing.fullAccessAliases', aliases.length > 0, t)} onChange={setIsAccepted} />}
    </TaskSheet>
  );
}
