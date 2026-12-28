import { isGroupOwner, sharingText, unavailableFolderMessage, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import React from 'react';
import { useTranslation } from 'react-i18next';

import ModalActions, { ModalButton } from '@/entrypoints/popup/components/Dialogs/ModalActions';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';

import type { UnavailableManifest } from '@aliasvault/client/sync/VaultSyncEngine';

type UnavailableFolderModalProps = {
  manifest: UnavailableManifest;
  /** The folder as the server lists it; null while that is not loaded, such as offline. */
  folder: SharedFolder | null;
  onLeave: (folder: SharedFolder) => void;
  onDelete: (folder: SharedFolder) => void;
  onClose: () => void;
};

/**
 * A shared folder that cannot be opened: why its items are missing, and leaving it, or deleting it for who administers it.
 */
const UnavailableFolderModal: React.FC<UnavailableFolderModalProps> = ({ manifest, folder, onLeave, onDelete, onClose }) => {
  const { t } = useTranslation();

  const footer = (
    <ModalActions>
      <ModalButton variant="secondary" onClick={onClose}>{t('common.close')}</ModalButton>
      {folder && (isGroupOwner(folder.group)
        ? <ModalButton id="delete-unavailable-folder" variant="danger" onClick={() => onDelete(folder)}>{sharingText.deleteSharedFolder}</ModalButton>
        : <ModalButton id="leave-unavailable-folder" variant="danger" onClick={() => onLeave(folder)}>{sharingText.leaveSharedFolder}</ModalButton>)}
    </ModalActions>
  );

  return (
    <ModalWrapper isOpen onClose={onClose} title={manifest.name ?? sharingText.sharedFolder} showCloseButton={false} footer={footer}>
      <p className="text-sm text-gray-600 dark:text-gray-300">{unavailableFolderMessage(manifest)}</p>
    </ModalWrapper>
  );
};

export default UnavailableFolderModal;
