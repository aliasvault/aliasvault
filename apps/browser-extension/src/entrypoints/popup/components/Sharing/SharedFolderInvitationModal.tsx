import { sharingFailureMessage, unwrapSharingResult } from '@aliasvault/client/sharing/SharingErrors';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { isCompleteAccountFingerprint, isInviterVerified } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import ModalActions, { ModalButton } from '@/entrypoints/popup/components/Dialogs/ModalActions';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';
import InlineValue from '@/entrypoints/popup/components/InlineValue';
import AccountFingerprintInput from '@/entrypoints/popup/components/Sharing/AccountFingerprintInput';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';

import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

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
  const webApi = useWebApi();
  const { t } = useTranslation();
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

  const needsFingerprint = askFingerprint || !isInviterVerified(invitation);

  /**
   * Accept, with the inviter's account fingerprint when it is needed.
   */
  const accept = async (): Promise<void> => {
    if (needsFingerprint && !isCompleteAccountFingerprint(code)) {
      return;
    }

    setBusy(true);
    setError(null);
    try {
      // The background syncs after accepting, which pulls the shared folder.
      const result = await sendMessage('SHARING_ACCEPT_INVITATION', { invitationId: invitation.id, username: invitation.inviterUsername, accountFingerprint: needsFingerprint ? code.trim() : undefined });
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
    <ModalActions>
      <ModalButton id="decline-invitation" variant="danger" disabled={busy} onClick={() => void decline()}>{t('common.decline')}</ModalButton>
      <ModalButton id="accept-invitation" type="submit" form="shared-folder-invitation-form" disabled={busy || (needsFingerprint && !isCompleteAccountFingerprint(code))}>{t('common.accept')}</ModalButton>
    </ModalActions>
  );

  return (
    <ModalWrapper
      isOpen
      onClose={onClose}
      title={t('sharing.sharedWithYou', { username: invitation.inviterUsername, folder: folderName })}
      footer={footer}
    >
      <form
        id="shared-folder-invitation-form"
        className="space-y-3"
        onSubmit={event => {
          event.preventDefault();
          void accept();
        }}
      >
        {needsFingerprint && (
          <>
            <p className="text-sm text-gray-600 dark:text-gray-300"><Trans i18nKey="sharing.inviterFingerprintExplanation" values={{ username: invitation.inviterUsername }} components={{ bold: <InlineValue /> }} /></p>
            <AccountFingerprintInput id="inviter-fingerprint" value={code} onChange={setCode} autoFocus />
          </>
        )}
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </form>
    </ModalWrapper>
  );
};

export default SharedFolderInvitationModal;
