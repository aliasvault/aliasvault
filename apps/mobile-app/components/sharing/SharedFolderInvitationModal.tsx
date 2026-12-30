import { isCompleteAccountFingerprint, isInviterVerified } from '@aliasvault/client/sharing/SharingView';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import React, { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { sharingFailureMessage, unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { EngineOperations } from '@/utils/EngineOperations';

import { useColors } from '@/hooks/useColorScheme';

import { InlineValue } from '@/components/common/InlineValue';
import { TaskSheet, taskSheetRaisedColor } from '@/components/common/TaskSheet';
import { FolderIcon } from '@/components/folders/FolderIcon';
import { AccountFingerprintInput } from '@/components/sharing/AccountFingerprintInput';
import { useWebApi } from '@/context/WebApiContext';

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
  const { t } = useTranslation();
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
      marginTop: 16,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 20,
    },
    disabled: {
      opacity: 0.5,
    },
    errorText: {
      color: colors.destructive,
      fontSize: 14,
      marginTop: 8,
    },
    explanationText: {
      color: colors.textMuted,
      fontSize: 14,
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
    summary: {
      alignItems: 'flex-start',
      backgroundColor: taskSheetRaisedColor(colors),
      borderColor: colors.accentBorder,
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 12,
      padding: 14,
    },
    summaryText: {
      color: colors.text,
      fontSize: 16,
    },
    summaryTexts: {
      flex: 1,
      gap: 4,
    },
  });

  if (!invitation) {
    return null;
  }

  // Also asked when accepting shows the engine holds no certification of an inviter the invitation marks as verified.
  const needsFingerprint = askFingerprint || !isInviterVerified(invitation);
  const canAccept = !busy && (!needsFingerprint || isCompleteAccountFingerprint(code));

  /**
   * Accept, with the inviter's account fingerprint when it is needed.
   */
  const accept = async (): Promise<void> => {
    if (!canAccept) {
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await EngineOperations.acceptSharedManifestInvitation({ invitationId: invitation.id, username: invitation.inviterUsername, accountFingerprint: needsFingerprint ? code.trim() : undefined });
      if (result.apiErrorCode === 'INVITER_NOT_VERIFIED' && !needsFingerprint) {
        setAskFingerprint(true);
        return;
      }
      unwrapSharingResult(result, t);
      await onDone(true);
    } catch (acceptError) {
      setError(sharingFailureMessage(acceptError, t));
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
      setError(sharingFailureMessage(declineError, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <TaskSheet isOpen onClose={onClose} busy={busy} title={t('common.invitation')} scrollable testID="folder-invitation-sheet">
      <View style={styles.summary}>
        <FolderIcon isShared size={32} color={colors.tint} />
        <View style={styles.summaryTexts}>
          <Text style={styles.summaryText} testID="invitation-summary"><Trans i18nKey="sharing.invitationSummary" values={{ username: invitation.inviterUsername, folder: folderName }} components={{ bold: <InlineValue /> }} /></Text>
          <Text style={styles.explanationText}>{t('sharing.invitationExplanation')}</Text>
        </View>
      </View>
      {needsFingerprint && (
        <>
          <Text style={styles.bodyText}><Trans i18nKey="sharing.inviterFingerprintExplanation" values={{ username: invitation.inviterUsername }} components={{ bold: <InlineValue /> }} /></Text>
          <AccountFingerprintInput value={code} onChange={setCode} editable={!busy} onSubmitEditing={() => void accept()} />
        </>
      )}
      {error && <Text style={styles.errorText}>{error}</Text>}
      <View style={styles.buttonRow}>
        <TouchableOpacity style={[styles.modalButton, styles.modalButtonDestructive, busy && styles.disabled]} disabled={busy} onPress={() => void decline()}>
          <Text style={styles.modalButtonPrimaryText}>{t('common.decline')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.modalButton, styles.modalButtonPrimary, !canAccept && styles.disabled]} disabled={!canAccept} onPress={() => void accept()}>
          {busy ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.modalButtonPrimaryText}>{t('common.accept')}</Text>}
        </TouchableOpacity>
      </View>
    </TaskSheet>
  );
};

export default SharedFolderInvitationModal;
