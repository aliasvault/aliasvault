import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import SharedFolderInvitationModal from '@/entrypoints/popup/components/Sharing/SharedFolderInvitationModal';
import UnavailableFolders from '@/entrypoints/popup/components/Sharing/UnavailableFolders';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import type { SharedFolders } from '@/entrypoints/popup/hooks/useSharedFolders';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { ReceivedManifestInvitation } from '@aliasvault/models/webapi';

type UseSharedFolderPillsOptions = {
  shared: SharedFolders;
  /** Called once an accepted invitation is synced in, with the shared folder and its name. */
  onJoined: (folder: FolderRef, name: string) => Promise<void> | void;
};

/**
 * The pills of the shared folders that are not in the vault: the ones that cannot be opened, and the invitations waiting for an answer.
 * @returns The pills (null when there are none) and the dialogs, to render where the hook is used
 */
export function useSharedFolderPills({ shared, onJoined }: UseSharedFolderPillsOptions): { pills: React.ReactNode; dialogs: React.ReactNode } {
  const { t } = useTranslation();
  const { loadStoredDatabase } = useDb();
  const [openInvitationId, setOpenInvitationId] = useState<string | null>(null);
  const openInvitation = shared.invitations.find(candidate => candidate.id === openInvitationId) ?? null;

  /**
   * The name of the shared folder an invitation is for.
   */
  const folderName = (invitation: ReceivedManifestInvitation): string => shared.invitationNames[invitation.id] ?? t('sharing.sharedFolder');

  /**
   * Close an unanswered invitation, reloading as it may be withdrawn or answered elsewhere by now.
   */
  const closeInvitation = (): void => {
    setOpenInvitationId(null);
    void shared.reload();
  };

  /**
   * Finish an answered invitation; an accepted one is synced in first.
   */
  const finishInvitation = async (invitation: ReceivedManifestInvitation, accepted: boolean): Promise<void> => {
    setOpenInvitationId(null);
    if (accepted) {
      const manifestId = invitation.manifestId.toLowerCase();
      // The background already synced.
      await loadStoredDatabase();
      await onJoined({ Id: manifestId, ManifestId: manifestId }, folderName(invitation));
    }
    await shared.reload();
  };

  const pills = shared.unavailable.length + shared.invitations.length > 0 ? (
    <>
      <UnavailableFolders shared={shared} />
      {shared.invitations.map(invitation => (
        <button
          key={invitation.id}
          data-invitation={invitation.id}
          onClick={() => setOpenInvitationId(invitation.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border border-dashed border-primary-500 bg-white text-gray-800 hover:bg-gray-50 dark:bg-gray-700/50 dark:text-gray-100 dark:hover:bg-gray-600/50 transition-colors"
        >
          <Icon name="mail" className="w-3.5 h-3.5" />
          <span className="truncate max-w-[120px]">{folderName(invitation)}</span>
          <span className="rounded-full bg-primary-500 px-1.5 py-0.5 text-xs font-medium text-white">{t('common.invitation')}</span>
        </button>
      ))}
    </>
  ) : null;

  const dialogs = (
    <>
      <SharedFolderInvitationModal
        invitation={openInvitation}
        folderName={openInvitation ? folderName(openInvitation) : ''}
        onDone={accepted => (openInvitation ? finishInvitation(openInvitation, accepted) : Promise.resolve())}
        onClose={closeInvitation}
      />
      {shared.removalModal}
    </>
  );

  return { pills, dialogs };
}
