import { isServerUnreachable } from '@aliasvault/client/api/errors/ExpectedFailure';
import { folderHasAliases } from '@aliasvault/client/email/FolderAliases';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { sharingView, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import { CapabilityKeys } from '@aliasvault/models/webapi';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCapabilities } from '@/context/CapabilityContext';
import { useConfirmModal } from '@/context/ConfirmModalContext';
import { useDb } from '@/context/DbContext';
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
  /** Whether the app is offline or the last load failed. */
  isUnreachable: boolean;
  myUserId: string;
  folders: SharedFolder[];
  unavailable: UnavailableManifest[];
  invitations: ReceivedManifestInvitation[];
  invitationNames: Record<string, string>;
  verifiedPeople: GroupMemberInfo[];
  ownFingerprint: string | null;
  reload: () => Promise<void>;
  /** Whether a folder (null: the whole manifest) holds email aliases; also true when that cannot be told. */
  hasAliases: (manifestId: string, folderId: string | null) => Promise<boolean>;
  leaveFolder: (target: SharedFolder, onRemoved?: () => void) => Promise<void>;
  deleteFolder: (target: SharedFolder, name: string, onRemoved?: () => void) => Promise<void>;
  isRemoving: boolean;
  /** The master password prompt of leaving and deleting, for the page to render. */
  removalModal: ReactNode;
};

/**
 * Load the sharing overview while folder sharing is enabled, again whenever a sync reports a different number of open
 * invitations or goes offline or back online, whenever another shared folder is opened, and on request.
 * @param openManifestId - the shared folder that is open, if any.
 */
export function useSharedFolders(openManifestId: string | null = null): SharedFolders {
  const { t } = useTranslation();
  const webApi = useWebApi();
  const { sqliteClient, isOffline, setIsOffline, loadStoredDatabase } = useDb();
  const { syncVault } = useVaultSync();
  const { showConfirmation } = useConfirmModal();
  const { askPassword, passwordModal } = usePasswordConfirmedAction();
  const [isRemoving, setIsRemoving] = useState(false);
  const isPageOpenRef = useRef(false);
  const isEnabled = useCapabilities()(CapabilityKeys.FolderSharing);
  const [loadFailed, setLoadFailed] = useState(false);
  const [view, setView] = useState<ReturnType<typeof sharingView>>(sharingView(null));
  const [invitationNames, setInvitationNames] = useState<Record<string, string>>({});
  const [unavailable, setUnavailable] = useState<UnavailableManifest[]>([]);
  const [ownFingerprint, setOwnFingerprint] = useState<string | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    if (!isEnabled) {
      return;
    }
    if (isOffline) {
      // Known to be offline, so nothing is tried until a sync gets through again.
      setLoadFailed(false);
      return;
    }
    try {
      const { overview, invitationNames: names } = await vaultStore.getSharingOverview();
      setLoadFailed(false);
      setView(sharingView(overview));
      setInvitationNames(names);
      setOwnFingerprint(await SharingService.ownAccountFingerprint());
    } catch (error) {
      // The vault keeps showing what it already knew; an unreachable server puts the app in offline mode, like a vault sync does.
      if (isServerUnreachable(error)) {
        await setIsOffline(true);
        return;
      }
      setLoadFailed(true);
    }
  }, [isEnabled, isOffline, setIsOffline]);

  useEffect(() => {
    void reload();
    return SharingService.watchReceivedInvitations(() => void reload());
  }, [reload, openManifestId]);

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

  const hasAliases = useCallback(async (manifestId: string, folderId: string | null): Promise<boolean> => {
    const isUnavailable = unavailable.some(manifest => manifest.manifestId.toLowerCase() === manifestId.toLowerCase());
    return folderHasAliases(isUnavailable ? null : sqliteClient, (await vaultStore.getVaultMetadata())?.privateEmailDomains, manifestId, folderId);
  }, [sqliteClient, unavailable]);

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
   * @param onRemoved - called once the folder is gone from this account's vault.
   */
  const leaveFolder = async (target: SharedFolder, onRemoved?: () => void): Promise<void> => {
    if (!await showConfirmation(t('sharing.leaveSharedFolder'), t('sharing.leaveSharedFolderConfirm'), t('sharing.leaveSharedFolder'), t('common.cancel'))) {
      return;
    }

    askPassword({
      title: t('sharing.leaveSharedFolder'),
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
    const message = t(await hasAliases(target.manifest.manifestId, null) ? 'sharing.deleteSharedFolderWithAliasesConfirm' : 'sharing.deleteSharedFolderConfirm', { folder: name });
    if (!await showConfirmation(t('items.folders.deleteFolder'), message, t('common.delete'), t('common.cancel'))) {
      return;
    }

    askPassword({
      title: t('items.folders.deleteFolder'),
      /**
       * Delete with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: answerChallenge => remove(SharingService.deleteSharedManifest(webApi, target.group.groupId, target.manifest.manifestId, answerChallenge)),
      /**
       * Sync the deletion in.
       */
      onDone: () => finishRemoval(onRemoved),
    });
  };

  return { isEnabled, isUnreachable: isOffline || loadFailed, ...view, unavailable, invitationNames, ownFingerprint, reload, hasAliases, leaveFolder, deleteFolder, isRemoving, removalModal: passwordModal };
}
