import { isGroupOwner, sharingText, unavailableFolderMessage, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import React from 'react';
import { useTranslation } from 'react-i18next';

import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import { ModalButton } from '@/components/shared/ModalActions';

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
    <>
      <ModalButton variant="secondary" onClick={onClose}>{t('common.close')}</ModalButton>
      {folder && (isGroupOwner(folder.group)
        ? <ModalButton id="delete-unavailable-folder" variant="danger" onClick={() => onDelete(folder)}>{sharingText.deleteSharedFolder}</ModalButton>
        : <ModalButton id="leave-unavailable-folder" variant="danger" onClick={() => onLeave(folder)}>{sharingText.leaveSharedFolder}</ModalButton>)}
    </>
  );

  return (
    <FormModal
      isOpen
      title={manifest.name ?? sharingText.sharedFolder}
      icon={<Icon name="exclamation" className="h-6 w-6 text-amber-600 dark:text-amber-500" />}
      iconBackgroundClass="bg-amber-100 dark:bg-amber-900/30"
      footerContent={footer}
      onClose={onClose}
    >
      <p className="text-sm text-gray-600 dark:text-gray-300">{unavailableFolderMessage(manifest)}</p>
    </FormModal>
  );
};

export default UnavailableFolderModal;
