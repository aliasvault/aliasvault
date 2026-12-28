import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { sharingText, sharingView, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import { CapabilityKeys } from '@aliasvault/models/webapi';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCapabilities } from '@/context/CapabilityContext';
import { useConfirmModal } from '@/context/ConfirmModalContext';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import { useVaultSync } from '@/hooks/useVaultSync';
import { vaultStore } from '@/vault/VaultStore';

import type { UnavailableManifest } from '@aliasvault/client/sync/VaultSyncEngine';
import type { GroupMemberInfo, ReceivedManifestInvitation } from '@aliasvault/models/webapi';
import type { ReactNode } from 'react';

/**
 * What the vault shows of sharing: the shared folders with their people, the ones that cannot be opened, the invitations
 * waiting for an answer, the people verified before and this account's own fingerprint. Also leaves and deletes a shared folder.
 */
export type SharedFolders = {
  isEnabled: boolean;
  myUserId: string;
  folders: SharedFolder[];
  unavailable: UnavailableManifest[];
  invitations: ReceivedManifestInvitation[];
  invitationNames: Record<string, string>;
  verifiedPeople: GroupMemberInfo[];
  ownFingerprint: string | null;
  reload: () => Promise<void>;
  leaveFolder: (target: SharedFolder, name: string, onRemoved?: () => void) => Promise<void>;
  deleteFolder: (target: SharedFolder, name: string, onRemoved?: () => void) => Promise<void>;
  isRemoving: boolean;
  /** The master password prompt of leaving and deleting, for the page to render. */
  removalModal: ReactNode;
};

/**
 * Load the sharing overview while vault sharing is enabled, again whenever a sync reports a different number of open
 * invitations, and on request.
 */
export function useSharedFolders(): SharedFolders {
  const { t } = useTranslation();
  const webApi = useWebApi();
  const { loadStoredDatabase } = useDb();
  const { syncVault } = useVaultSync();
  const { showConfirmation } = useConfirmModal();
  const notifications = useNotifications();
  const { askPassword, passwordModal } = usePasswordConfirmedAction();
  const [isRemoving, setIsRemoving] = useState(false);
  const isPageOpenRef = useRef(false);
  const isEnabled = useCapabilities()(CapabilityKeys.VaultSharing);
  const [view, setView] = useState<ReturnType<typeof sharingView>>(sharingView(null));
  const [invitationNames, setInvitationNames] = useState<Record<string, string>>({});
  const [unavailable, setUnavailable] = useState<UnavailableManifest[]>([]);
  const [ownFingerprint, setOwnFingerprint] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    if (!isEnabled) {
      return;
    }
    try {
      const { overview, invitationNames: names } = await vaultStore.getSharingOverview();
      setView(sharingView(overview));
      setInvitationNames(names);
      setOwnFingerprint(await SharingService.ownAccountFingerprint());
    } catch {
      // Offline or not reachable: the vault keeps showing what it already knew.
    }
  }, [isEnabled]);

  useEffect(() => {
    void reload();
    return SharingService.watchReceivedInvitations(() => void reload());
  }, [reload]);

  useEffect(() => {
    void SharingService.unavailableManifests().then(setUnavailable);
    return SharingService.watchUnavailableManifests(setUnavailable);
  }, []);

  useEffect(() => {
    isPageOpenRef.current = true;
    return (): void => {
      isPageOpenRef.current = false;
    };
  }, []);

  /**
   * Run the removal on the server; a refused password ends it.
   * @param request - the API call.
   */
  const remove = async (request: Promise<void>): Promise<void> => {
    setIsRemoving(true);
    try {
      await request;
    } catch (error) {
      setIsRemoving(false);
      throw error;
    }
  };

  /**
   * Sync the removal in. The folder is gone on the server at this point, also when this fails.
   * @param onRemoved - called once done, unless the user already went to another page.
   */
  const finishRemoval = async (onRemoved?: () => void): Promise<void> => {
    try {
      await syncVault();
      await loadStoredDatabase();
      await reload();
    } catch (error) {
      console.error('Failed to sync in the removed shared folder:', error);
    } finally {
      setIsRemoving(false);
    }
    if (isPageOpenRef.current) {
      onRemoved?.();
    }
  };

  /**
   * Leave a shared folder, after a confirmation and the master password.
   * @param target - the shared folder.
   * @param name - its name as shown.
   * @param onRemoved - called once the folder is gone from this account's vault.
   */
  const leaveFolder = async (target: SharedFolder, name: string, onRemoved?: () => void): Promise<void> => {
    if (!await showConfirmation(sharingText.leaveSharedFolder, sharingText.leaveSharedFolderConfirm(name), sharingText.leaveSharedFolder, t('common.cancel'))) {
      return;
    }

    askPassword({
      title: sharingText.leaveSharedFolder,
      description: sharingText.leaveSharedFolderPasswordPrompt(name),
      failureMessage: sharingText.errors.revokeAccessFailed,
      /**
       * Leave with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => remove(SharingService.leaveSharedManifest(webApi, target.group.groupId, target.manifest.manifestId, answerChallenge)),
      /**
       * Sync the removal in.
       */
      onDone: () => finishRemoval(onRemoved),
    });
  };

  /**
   * Delete a shared folder for everyone, after a confirmation and the master password.
   * @param target - the shared folder.
   * @param name - its name as shown.
   * @param onRemoved - called once the folder is gone from this account's vault.
   */
  const deleteFolder = async (target: SharedFolder, name: string, onRemoved?: () => void): Promise<void> => {
    if (!await showConfirmation(sharingText.deleteSharedFolder, sharingText.deleteSharedFolderConfirm(name), t('common.delete'), t('common.cancel'))) {
      return;
    }

    askPassword({
      title: sharingText.deleteSharedFolder,
      description: sharingText.deleteSharedFolderPasswordPrompt(name),
      failureMessage: sharingText.errors.deleteSharedFolderFailed,
      /**
       * Delete with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => remove(SharingService.deleteSharedManifest(webApi, target.group.groupId, target.manifest.manifestId, answerChallenge)),
      /**
       * Sync the deletion in and report it.
       */
      onDone: async () => {
        await finishRemoval(onRemoved);
        notifications.addSuccessMessage(sharingText.sharedFolderDeleted);
      },
    });
  };

  return { isEnabled, ...view, unavailable, invitationNames, ownFingerprint, reload, leaveFolder, deleteFolder, isRemoving, removalModal: passwordModal };
}
