import { sharingText, sharingView, type SharedFolder } from '@aliasvault/client/sharing/SharingView';
import { SharingService, type InvitationNameDecryptor } from '@aliasvault/client/sharing/SharingService';
import { CapabilityKeys } from '@aliasvault/models/webapi';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner-native';

import emitter from '@/utils/EventEmitter';
import { sharingFailureMessage } from '@/utils/SharingErrors';
import { SharingOperations } from '@/utils/SharingOperations';

import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import { useVaultSync } from '@/hooks/useVaultSync';

import { useCapabilities } from '@/context/CapabilityContext';
import { useDialog } from '@/context/DialogContext';
import { useWebApi } from '@/context/WebApiContext';
import NativeVaultManager from '@/specs/NativeVaultManager';

import type { SrpChallengeResponder } from '@aliasvault/client/sharing/SharingService';
import type { UnavailableManifest } from '@aliasvault/client/sync/VaultSyncEngine';
import type { GroupMemberInfo, ReceivedManifestInvitation } from '@aliasvault/models/webapi';

/** Decrypts an invitation's vault name natively, where the account private key lives. */
const decryptNameNatively: InvitationNameDecryptor = (encryptedName, manifestId) => NativeVaultManager.decryptManifestInvitationName(encryptedName, manifestId);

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
  leaveFolder: (target: SharedFolder, name: string, onRemoved?: () => void) => void;
  deleteFolder: (target: SharedFolder, name: string, onRemoved?: () => void) => void;
  /** Whether leaving or deleting runs, until it is synced in. */
  isRemoving: boolean;
};

/** The texts and the API call of leaving or deleting a shared folder. */
type FolderRemoval = {
  title: string;
  confirmMessage: string;
  confirmText: string;
  passwordPrompt: string;
  failureMessage: string;
  successMessage?: string;
  perform: (answerChallenge: SrpChallengeResponder) => Promise<void>;
  onRemoved?: () => void;
};

/**
 * Load the sharing overview while vault sharing is enabled: when the screen gains focus, after every sync, and on request.
 */
export function useSharedFolders(): SharedFolders {
  const { t } = useTranslation();
  const webApi = useWebApi();
  const { syncVault } = useVaultSync();
  const { showAlert, showConfirm } = useDialog();
  const runWithPassword = usePasswordConfirmedAction();
  const [isRemoving, setIsRemoving] = useState(false);
  const isScreenOpenRef = useRef(false);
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
      const overview = await SharingOperations.getSharingOverview();
      setView(sharingView(overview));
      setInvitationNames(await SharingService.openInvitationNames(overview.receivedInvitations, decryptNameNatively));
      // The own fingerprint is derived natively from the signing private key, which only the native layer can open.
      setOwnFingerprint(await NativeVaultManager.getSigningKeyFingerprint());
    } catch {
      // Offline or not reachable: the vault keeps showing what it already knew.
    }
  }, [isEnabled]);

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

  /**
   * Ask for confirmation and the master password, remove the folder on the server and sync that in.
   */
  const confirmRemoval = useCallback(({ title, confirmMessage, confirmText, passwordPrompt, failureMessage, successMessage, perform, onRemoved }: FolderRemoval): void => {
    showConfirm(title, confirmMessage, confirmText, async () => {
      try {
        const done = await runWithPassword(title, passwordPrompt, confirmText, answerChallenge => {
          setIsRemoving(true);
          return perform(answerChallenge);
        });
        if (!done) {
          return;
        }
        await syncVault();
        emitter.emit('itemChanged');
        await reload();
        if (successMessage) {
          toast.success(successMessage);
        }
        // The user may have left the screen while this ran.
        if (isScreenOpenRef.current) {
          onRemoved?.();
        }
      } catch (removeError) {
        showAlert(title, sharingFailureMessage(removeError, failureMessage));
      } finally {
        setIsRemoving(false);
      }
    }, { confirmStyle: 'destructive' });
  }, [showConfirm, showAlert, runWithPassword, syncVault, reload]);

  /**
   * Leave a shared folder, after a confirmation and the master password.
   * @param target - the shared folder.
   * @param name - its name as shown.
   * @param onRemoved - called once the folder is gone from this account's vault.
   */
  const leaveFolder = useCallback((target: SharedFolder, name: string, onRemoved?: () => void): void => confirmRemoval({
    title: sharingText.leaveVault,
    confirmMessage: sharingText.leaveVaultConfirm(name),
    confirmText: sharingText.leaveVault,
    passwordPrompt: sharingText.leaveVaultPasswordPrompt(name),
    failureMessage: sharingText.errors.revokeAccessFailed,
    perform: answerChallenge => SharingService.leaveSharedManifest(webApi, target.group.groupId, target.manifest.manifestId, answerChallenge),
    onRemoved,
  }), [confirmRemoval, webApi]);

  /**
   * Delete a shared folder for everyone, after a confirmation and the master password.
   * @param target - the shared folder.
   * @param name - its name as shown.
   * @param onRemoved - called once the folder is gone from this account's vault.
   */
  const deleteFolder = useCallback((target: SharedFolder, name: string, onRemoved?: () => void): void => confirmRemoval({
    title: sharingText.deleteVault,
    confirmMessage: sharingText.deleteVaultConfirm(name),
    confirmText: t('common.delete'),
    passwordPrompt: sharingText.deleteVaultPasswordPrompt(name),
    failureMessage: sharingText.errors.deleteVaultFailed,
    successMessage: sharingText.vaultDeleted,
    perform: answerChallenge => SharingService.deleteSharedManifest(webApi, target.group.groupId, target.manifest.manifestId, answerChallenge),
    onRemoved,
  }), [confirmRemoval, webApi, t]);

  return { isEnabled, ...view, unavailable, invitationNames, ownFingerprint, reload, leaveFolder, deleteFolder, isRemoving };
}
