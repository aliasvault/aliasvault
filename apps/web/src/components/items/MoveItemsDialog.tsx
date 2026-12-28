import { MAX_LISTED_ALIASES } from '@aliasvault/client/email/AliasMove';
import { sharedFolderName } from '@aliasvault/client/email/AliasOwner';
import { withAliasNotice } from '@aliasvault/client/email/FolderAliases';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessageError from '@/components/alerts/AlertMessageError';
import ConfirmCheckbox from '@/components/shared/ConfirmCheckbox';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';

import type { Folder } from '@aliasvault/client/database/repositories/FolderRepository';
import type { PendingItemMove } from '@aliasvault/client/email/AliasMove';

type MoveItemsDialogProps = {
  move: PendingItemMove;
  folders: Folder[];
  isWorking: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * Confirms a move into or out of a shared folder: who can see the items, and the email aliases that move along.
 * Other platform implementations: MoveItemsDialog.tsx (browser extension, mobile).
 */
const MoveItemsDialog: React.FC<MoveItemsDialogProps> = ({ move: { summary, aliases }, folders, isWorking, error, onConfirm, onClose }) => {
  const { t } = useTranslation();
  const [isAccepted, setIsAccepted] = useState(false);

  return (
    <FormModal
      isOpen
      id="move-items-dialog"
      title={t('items.selection.moveTitle', { count: summary.toMove.length })}
      confirmText={t('items.selection.move')}
      confirmDisabled={summary.toShared && !isAccepted}
      isLoading={isWorking}
      onConfirm={onConfirm}
      onClose={() => !isWorking && onClose()}
      iconBackgroundClass="bg-amber-100 dark:bg-amber-900/30"
      icon={<Icon name="exclamation" className="h-6 w-6 text-amber-600 dark:text-amber-400" />}>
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
        {error && <AlertMessageError message={error} hasTopMargin={false} />}
      </div>
    </FormModal>
  );
};

export default MoveItemsDialog;
