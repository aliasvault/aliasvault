import { sharingText, isInviterVerified } from '@aliasvault/client/sharing/SharingView';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { sharingFailureMessage, unwrapSharingResult } from '@/utils/SharingErrors';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet, taskSheetRaisedColor } from '@/components/common/TaskSheet';
import { useWebApi } from '@/context/WebApiContext';
import NativeVaultManager from '@/specs/NativeVaultManager';

import type { VaultSyncSharingInputs } from '@aliasvault/client/sync/VaultSyncEngine';
import type { ReceivedManifestInvitation } from '@aliasvault/models/webapi';

interface ISharedFolderInvitationModalProps {
  invitation: ReceivedManifestInvitation | null;
  /** The name of the shared folder, as the invitation carries it. */
  folderName: string;
  /** Called once the invitation was accepted or declined. */
  onDone: (accepted: boolean) => Promise<void>;
  onClose: () => void;
}

/**
 * An invitation to a shared folder: accept or decline it. Accepting from an inviter this account has not verified yet
 * needs their account fingerprint, which is asked for right away.
 */
export const SharedFolderInvitationModal: React.FC<ISharedFolderInvitationModalProps> = ({ invitation, folderName, onDone, onClose }) => {
  const colors = useColors();
  const webApi = useWebApi();
  const [askFingerprint, setAskFingerprint] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the dialog for each invitation
    setAskFingerprint(false);
    setCode('');
    setError(null);
  }, [invitation?.id]);

  const styles = StyleSheet.create({
    bodyText: {
      color: colors.text,
      fontSize: 15,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 20,
    },
    codeInput: {
      backgroundColor: taskSheetRaisedColor(colors),
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      color: colors.text,
      fontSize: 16,
      marginTop: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    disabled: {
      opacity: 0.5,
    },
    errorText: {
      color: colors.destructive,
      fontSize: 14,
      marginTop: 8,
    },
    modalButton: {
      alignItems: 'center',
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      flex: 1,
      paddingVertical: 12,
    },
    modalButtonDestructive: {
      backgroundColor: colors.destructive,
      borderWidth: 0,
    },
    modalButtonPrimary: {
      backgroundColor: colors.tint,
      borderWidth: 0,
    },
    modalButtonPrimaryText: {
      color: colors.white,
      fontSize: 16,
      fontWeight: '600',
    },
  });

  if (!invitation) {
    return null;
  }

  // Also asked when accepting shows the engine holds no certification of an inviter the invitation marks as verified.
  const needsFingerprint = askFingerprint || !isInviterVerified(invitation);

  /**
   * Accept, with the inviter's account fingerprint when it is needed.
   */
  const accept = async (): Promise<void> => {
    if (needsFingerprint && code.trim().length === 0) {
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await NativeVaultManager.runSharingOperation('acceptSharedManifestInvitation', JSON.stringify({ invitationId: invitation.id, username: invitation.inviterUsername, accountFingerprint: needsFingerprint ? code.trim() : undefined } satisfies VaultSyncSharingInputs['acceptSharedManifestInvitation']));
      if (result.apiErrorCode === 'INVITER_NOT_VERIFIED') {
        setAskFingerprint(true);
      }
      unwrapSharingResult(result, sharingText.errors.invitationGone);
      await onDone(true);
    } catch (acceptError) {
      setError(sharingFailureMessage(acceptError, sharingText.errors.invitationGone));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Decline the invitation.
   */
  const decline = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await SharingService.declineInvitation(webApi, invitation.id);
      await onDone(false);
    } catch (declineError) {
      setError(sharingFailureMessage(declineError, sharingText.errors.invitationGone));
    } finally {
      setBusy(false);
    }
  };

  const canAccept = !busy && !(needsFingerprint && code.trim().length === 0);

  return (
    <TaskSheet isOpen onClose={onClose} busy={busy} title={sharingText.sharedWithYou(invitation.inviterUsername, folderName)} scrollable testID="folder-invitation-sheet">
      {needsFingerprint ? (
        <>
          <Text style={styles.bodyText}>{sharingText.inviterFingerprintExplanation(invitation.inviterUsername)}</Text>
          <TextInput
            style={styles.codeInput}
            value={code}
            onChangeText={setCode}
            placeholder={sharingText.fingerprintPlaceholder}
            placeholderTextColor={colors.placeholder}
            keyboardType="number-pad"
            autoCorrect={false}
            editable={!busy}
            onSubmitEditing={() => void accept()}
          />
        </>
      ) : (
        <Text style={styles.bodyText}>{sharingText.sharedWithYouHint}</Text>
      )}
      {error && <Text style={styles.errorText}>{error}</Text>}
      <View style={styles.buttonRow}>
        <TouchableOpacity style={[styles.modalButton, styles.modalButtonDestructive, busy && styles.disabled]} disabled={busy} onPress={() => void decline()}>
          <Text style={styles.modalButtonPrimaryText}>{sharingText.decline}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.modalButton, styles.modalButtonPrimary, !canAccept && styles.disabled]} disabled={!canAccept} onPress={() => void accept()}>
          {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.modalButtonPrimaryText}>{sharingText.accept}</Text>}
        </TouchableOpacity>
      </View>
    </TaskSheet>
  );
};

export default SharedFolderInvitationModal;
