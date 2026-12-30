import { isServerUnreachable } from '@aliasvault/client/api/errors/ExpectedFailure';
import { folderHasAliases } from '@aliasvault/client/email/FolderAliases';
import { sharingView, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import { sharingFailureMessage } from '@aliasvault/client/sharing/SharingErrors';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { CapabilityKeys } from '@aliasvault/models/webapi';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner-native';

import emitter from '@/utils/EventEmitter';
import { EngineOperations } from '@/utils/EngineOperations';

import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import { useVaultSync } from '@/hooks/useVaultSync';

import { useCapabilities } from '@/context/CapabilityContext';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';
import { useWebApi } from '@/context/WebApiContext';
import NativeVaultManager from '@/specs/NativeVaultManager';

import type { SrpChallengeResponder } from '@aliasvault/client/sharing/SharingService';
import type { UnavailableManifest } from '@aliasvault/client/sync/VaultSyncEngine';
import type { GroupMemberInfo, ReceivedManifestInvitation } from '@aliasvault/models/webapi';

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
  leaveFolder: (target: SharedFolder, onRemoved?: () => void) => void;
  deleteFolder: (target: SharedFolder, name: string, onRemoved?: () => void) => Promise<void>;
  /** Whether leaving or deleting runs, until it is synced in. */
  isRemoving: boolean;
};

/** The texts and the API call of leaving or deleting a shared folder. */
type FolderRemoval = {
  title: string;
  confirmMessage: string;
  confirmText: string;
  perform: (answerChallenge: SrpChallengeResponder) => Promise<void>;
  onRemoved?: () => void;
};

/**
 * Load the sharing overview while folder sharing is enabled: when the screen gains focus, after every sync, and on request.
 */
export function useSharedFolders(): SharedFolders {
  const { t } = useTranslation();
  const webApi = useWebApi();
  const { sqliteClient, isOffline, setIsOffline, getVaultMetadata } = useDb();
  const { syncVault } = useVaultSync();
  const { showAlert, showConfirm } = useDialog();
  const runWithPassword = usePasswordConfirmedAction();
  const [isRemoving, setIsRemoving] = useState(false);
  const isScreenOpenRef = useRef(false);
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
      const { overview, invitationNames: names } = await EngineOperations.getSharingOverview();
      setLoadFailed(false);
      setView(sharingView(overview));
      setInvitationNames(names);
      // The own fingerprint is derived natively from the signing private key, which only the native layer can open.
      setOwnFingerprint(await NativeVaultManager.getSigningKeyFingerprint());
    } catch (error) {
      // The vault keeps showing what it already knew; an unreachable server puts the app in offline mode, like a vault sync does.
      if (isServerUnreachable(error)) {
        await setIsOffline(true);
        return;
      }
      setLoadFailed(true);
    }
  }, [isEnabled, isOffline, setIsOffline]);

  /**
   * Read which shared folders the last sync could not open, and load the overview.
   */
  const refresh = useCallback((): void => {
    NativeVaultManager.getUnavailableManifests().then(json => setUnavailable(json ? JSON.parse(json) as UnavailableManifest[] : [])).catch(() => setUnavailable([]));
    void reload();
  }, [reload]);

  useFocusEffect(refresh);

  useEffect(() => {
    const subscription = emitter.addListener('vaultSynced', refresh);
    return (): void => subscription.remove();
  }, [refresh]);

  useEffect(() => {
    isScreenOpenRef.current = true;
    return (): void => {
      isScreenOpenRef.current = false;
    };
  }, []);

  const hasAliases = useCallback(async (manifestId: string, folderId: string | null): Promise<boolean> => {
    const isUnavailable = unavailable.some(manifest => manifest.manifestId.toLowerCase() === manifestId.toLowerCase());
    return folderHasAliases(isUnavailable ? null : sqliteClient, (await getVaultMetadata())?.privateEmailDomains, manifestId, folderId);
  }, [sqliteClient, getVaultMetadata, unavailable]);

  /**
   * Ask for confirmation and the master password, remove the folder on the server and sync that in.
   */
  const confirmRemoval = useCallback(({ title, confirmMessage, confirmText, perform, onRemoved }: FolderRemoval): void => {
    showConfirm(title, confirmMessage, confirmText, async () => {
      try {
        const done = await runWithPassword(title, t('auth.setup.passwordStep.masterPasswordPlaceholder'), confirmText, answerChallenge => {
          setIsRemoving(true);
          return perform(answerChallenge);
        });
        if (!done) {
          return;
        }
        await syncVault();
        emitter.emit('itemChanged');
        await reload();
        // The user may have left the screen while this ran.
        if (isScreenOpenRef.current) {
          onRemoved?.();
        }
      } catch (removeError) {
        showAlert(title, sharingFailureMessage(removeError, t));
      } finally {
        setIsRemoving(false);
      }
    }, { confirmStyle: 'destructive' });
  }, [showConfirm, showAlert, runWithPassword, syncVault, reload]);

  /**
   * Leave a shared folder, after a confirmation and the master password.
   * @param target - the shared folder.
   * @param onRemoved - called once the folder is gone from this account's vault.
   */
  const leaveFolder = useCallback((target: SharedFolder, onRemoved?: () => void): void => confirmRemoval({
    title: t('sharing.leaveSharedFolder'),
    confirmMessage: t('sharing.leaveSharedFolderConfirm'),
    confirmText: t('sharing.leaveSharedFolder'),
    perform: answerChallenge => SharingService.leaveSharedManifest(webApi, target.group.groupId, target.manifest.manifestId, answerChallenge),
    onRemoved,
  }), [confirmRemoval, webApi]);

  /**
   * Delete a shared folder for everyone, after a confirmation and the master password.
   * @param target - the shared folder.
   * @param name - its name as shown.
   * @param onRemoved - called once the folder is gone from this account's vault.
   */
  const deleteFolder = useCallback(async (target: SharedFolder, name: string, onRemoved?: () => void): Promise<void> => confirmRemoval({
    title: t('items.folders.deleteFolder'),
    confirmMessage: t(await hasAliases(target.manifest.manifestId, null) ? 'sharing.deleteSharedFolderWithAliasesConfirm' : 'sharing.deleteSharedFolderConfirm', { folder: name }),
    confirmText: t('common.delete'),
    perform: answerChallenge => SharingService.deleteSharedManifest(webApi, target.group.groupId, target.manifest.manifestId, answerChallenge),
    onRemoved,
  }), [confirmRemoval, hasAliases, webApi, t]);

  return { isEnabled, isUnreachable: isOffline || loadFailed, ...view, unavailable, invitationNames, ownFingerprint, reload, hasAliases, leaveFolder, deleteFolder, isRemoving };
}
