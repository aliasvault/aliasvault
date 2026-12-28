import { MAX_LISTED_ALIASES } from '@aliasvault/client/email/AliasMove';
import { sharedFolderName } from '@aliasvault/client/email/AliasOwner';
import { withAliasNotice } from '@aliasvault/client/email/FolderAliases';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import ConfirmCheckbox from '@/entrypoints/popup/components/Dialogs/ConfirmCheckbox';
import ModalActions, { ModalButton } from '@/entrypoints/popup/components/Dialogs/ModalActions';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';

import type { Folder } from '@aliasvault/client/database/repositories/FolderRepository';
import type { PendingItemMove } from '@aliasvault/client/email/AliasMove';

type MoveItemsDialogProps = {
  move: PendingItemMove;
  folders: Folder[];
  isWorking: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * Confirms a move into or out of a shared folder: who can see the items, and the email aliases that move along.
 * Other platform implementations: MoveItemsDialog.tsx (web, mobile).
 */
const MoveItemsDialog: React.FC<MoveItemsDialogProps> = ({ move: { summary, aliases }, folders, isWorking, error, onConfirm, onClose }) => {
  const { t } = useTranslation();
  const [isAccepted, setIsAccepted] = useState(false);

  const footer = (
    <ModalActions>
      <ModalButton variant="secondary" disabled={isWorking} onClick={onClose}>{t('common.cancel')}</ModalButton>
      <ModalButton id="move-items-confirm" disabled={summary.toShared && !isAccepted} isLoading={isWorking} onClick={onConfirm}>{t('items.selection.move')}</ModalButton>
    </ModalActions>
  );

  return (
    <ModalWrapper isOpen onClose={() => !isWorking && onClose()} title={t('items.selection.moveTitle', { count: summary.toMove.length })} maxWidth="max-w-sm" footer={footer}>
      <div className="space-y-3 text-sm text-gray-500 dark:text-gray-400">
        {summary.fromShared && <p>{t('items.selection.moveOutOfShared')}</p>}
        {aliases.length > 0 && (
          <>
            <p>{t('sharing.aliasOwner.moveAlong')}</p>
            <ul className="text-gray-900 dark:text-white">
              {aliases.slice(0, MAX_LISTED_ALIASES).map(alias => <li key={`${alias.sourceManifestId}|${alias.address}`} className="break-all">{alias.address}</li>)}
              {aliases.length > MAX_LISTED_ALIASES && <li className="text-gray-500 dark:text-gray-400">{t('common.moreCount', { count: aliases.length - MAX_LISTED_ALIASES })}</li>}
            </ul>
          </>
        )}
        {summary.toShared && <ConfirmCheckbox isChecked={isAccepted} label={withAliasNotice(t('sharing.acceptFullAccess', { folder: sharedFolderName(folders, summary.targetManifestId, t) }), 'sharing.fullAccessAliases', aliases.length > 0, t)} onChange={setIsAccepted} />}
        {error && <p className="text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </ModalWrapper>
  );
};

export default MoveItemsDialog;
