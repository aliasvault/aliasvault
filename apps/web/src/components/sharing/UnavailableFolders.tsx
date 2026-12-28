import { sharingText, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';
import UnavailableFolderModal from '@/components/sharing/UnavailableFolderModal';
import { type SharedFolders } from '@/hooks/useSharedFolders';

type UnavailableFoldersProps = {
  shared: SharedFolders;
};

/**
 * The shared folders that cannot be opened, as pills in the folder list, so it is clear why their items are missing.
 */
const UnavailableFolders: React.FC<UnavailableFoldersProps> = ({ shared }) => {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);

  const opened = shared.unavailable.find(manifest => manifest.manifestId === openId) ?? null;

  /**
   * Open a folder's explanation. Leaving needs the server's current view, which is not loaded yet when the app was opened offline.
   * @param manifestId - the shared folder.
   */
  const open = (manifestId: string): void => {
    setOpenId(manifestId);
    void shared.reload();
  };

  /**
   * Close the explanation and start leaving or deleting the folder.
   * @param remove - the removal to start.
   * @param target - the shared folder.
   */
  const startRemoval = (remove: SharedFolders['leaveFolder'], target: SharedFolder): void => {
    setOpenId(null);
    void remove(target, opened?.name ?? sharingText.sharedFolder);
  };

  return (
    <>
      {shared.unavailable.map(manifest => (
        <button
          key={manifest.manifestId}
          data-unavailable-folder={manifest.manifestId}
          onClick={() => open(manifest.manifestId)}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm rounded-lg border border-dashed border-amber-500 bg-white text-gray-800 hover:bg-gray-50 dark:bg-gray-700/50 dark:text-gray-100 dark:hover:bg-gray-600/50 transition-colors"
        >
          <Icon name="exclamation" className="w-4 h-4 text-amber-600 dark:text-amber-500" />
          <span className="truncate max-w-[150px]">{manifest.name ?? sharingText.sharedFolder}</span>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">{t('common.unavailable')}</span>
        </button>
      ))}
      {opened && (
        <UnavailableFolderModal
          manifest={opened}
          folder={shared.folders.find(folder => folder.manifest.manifestId.toLowerCase() === opened.manifestId.toLowerCase()) ?? null}
          onLeave={target => startRemoval(shared.leaveFolder, target)}
          onDelete={target => startRemoval(shared.deleteFolder, target)}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
};

export default UnavailableFolders;
