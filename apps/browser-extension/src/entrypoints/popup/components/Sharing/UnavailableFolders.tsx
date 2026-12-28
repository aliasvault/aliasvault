import { sharingText, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import UnavailableFolderModal from '@/entrypoints/popup/components/Sharing/UnavailableFolderModal';
import { type SharedFolders } from '@/entrypoints/popup/hooks/useSharedFolders';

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
    remove(target, opened?.name ?? sharingText.sharedFolder);
  };

  return (
    <>
      {shared.unavailable.map(manifest => (
        <button
          key={manifest.manifestId}
          data-unavailable-folder={manifest.manifestId}
          onClick={() => open(manifest.manifestId)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border border-dashed border-amber-500 bg-white text-gray-800 hover:bg-gray-50 dark:bg-gray-700/50 dark:text-gray-100 dark:hover:bg-gray-600/50 transition-colors"
        >
          <Icon name="exclamation" className="w-3.5 h-3.5 text-amber-600 dark:text-amber-500" />
          <span className="truncate max-w-[120px]">{manifest.name ?? sharingText.sharedFolder}</span>
          <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">{t('common.unavailable')}</span>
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
