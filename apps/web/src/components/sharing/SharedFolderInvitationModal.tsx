import { sharingFailureMessage, unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { isCompleteAccountFingerprint, isInviterVerified } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import AlertMessageError from '@/components/alerts/AlertMessageError';
import FolderIcon from '@/components/folders/FolderIcon';
import AccountFingerprintInput from '@/components/settings/AccountFingerprintInput';
import FormModal from '@/components/shared/FormModal';
import InlineValue from '@/components/shared/InlineValue';
import { ModalButton } from '@/components/shared/ModalActions';
import { useWebApi } from '@/context/WebApiContext';
import { vaultStore } from '@/vault/VaultStore';

import type { ReceivedManifestInvitation } from '@aliasvault/models/webapi';

type SharedFolderInvitationModalProps = {
  invitation: ReceivedManifestInvitation | null;
  folderName: string;
  onDone: (accepted: boolean) => Promise<void>;
  onClose: () => void;
};

/**
 * An invitation to a shared folder: accept or decline it. Accepting from an inviter this account has not verified yet
 * needs their account fingerprint, which is asked for right away.
 */
const SharedFolderInvitationModal: React.FC<SharedFolderInvitationModalProps> = ({ invitation, folderName, onDone, onClose }) => {
  const { t } = useTranslation();
  const webApi = useWebApi();
  const [askFingerprint, setAskFingerprint] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAskFingerprint(false);
    setCode('');
    setError(null);
  }, [invitation?.id]);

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
      const result = await vaultStore.acceptSharedManifestInvitation({ invitationId: invitation.id, username: invitation.inviterUsername, accountFingerprint: needsFingerprint ? code.trim() : undefined });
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

  const footer = (
    <>
      <ModalButton id="decline-invitation" variant="danger" disabled={busy} onClick={() => void decline()}>{t('common.decline')}</ModalButton>
      <ModalButton id="accept-invitation" disabled={!canAccept} onClick={() => void accept()}>{t('common.accept')}</ModalButton>
    </>
  );

  return (
    <FormModal
      isOpen
      title={t('common.invitation')}
      footerContent={footer}
      showCloseButton
      onClose={onClose}
      onConfirm={() => void accept()}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-gray-300 bg-gray-50 p-4 dark:border-gray-600 dark:bg-gray-700/50">
          <FolderIcon isShared className="w-8 h-8 text-primary-500 dark:text-primary-400" />
          <div className="min-w-0 flex-1 space-y-1">
            <p id="invitation-summary" className="text-gray-900 break-words dark:text-white"><Trans i18nKey="sharing.invitationSummary" values={{ username: invitation.inviterUsername, folder: folderName }} components={{ bold: <strong className="font-semibold" /> }} /></p>
            <p className="text-sm text-gray-600 dark:text-gray-300">{t('sharing.invitationExplanation')}</p>
          </div>
        </div>
        {needsFingerprint && (
          <>
            <p className="text-sm text-gray-600 dark:text-gray-300"><Trans i18nKey="sharing.inviterFingerprintExplanation" values={{ username: invitation.inviterUsername }} components={{ bold: <InlineValue /> }} /></p>
            <AccountFingerprintInput id="inviter-fingerprint" value={code} onChange={setCode} autoFocus />
          </>
        )}
        {error && <AlertMessageError message={error} hasTopMargin={false} />}
      </div>
    </FormModal>
  );
};

export default SharedFolderInvitationModal;
