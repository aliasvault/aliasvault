import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { sharingText, isInviterVerified } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';

import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';
import { sharingFailureMessage, unwrapSharingResult } from '@/entrypoints/popup/utils/SharingErrors';

import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

import type { ReceivedManifestInvitation } from '@aliasvault/models/webapi';

const INPUT_CLASS = 'w-full p-2 text-sm border dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-primary-500 focus:border-primary-500';
const PRIMARY_BUTTON_CLASS = 'px-3 py-1.5 text-sm rounded-md bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white';
const DANGER_BUTTON_CLASS = 'px-3 py-1.5 text-sm rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white';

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
    if (needsFingerprint && code.trim().length === 0) {
      return;
    }

    setBusy(true);
    setError(null);
    try {
      // The background syncs after accepting, which pulls the shared folder.
      const result = await sendMessage('GROUP_ACCEPT_MANIFEST_INVITATION', { invitationId: invitation.id, accountFingerprint: needsFingerprint ? code.trim() : undefined });
      if (result.apiErrorCode === 'INVITER_NOT_VERIFIED') {
        setAskFingerprint(true);
      }
      unwrapSharingResult(result);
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

  const footer = (
    <div className="flex justify-end gap-2">
      <button id="decline-invitation" type="button" disabled={busy} onClick={() => void decline()} className={DANGER_BUTTON_CLASS}>{sharingText.decline}</button>
      <button id="accept-invitation" type="submit" form="shared-folder-invitation-form" disabled={busy || (needsFingerprint && code.trim().length === 0)} className={PRIMARY_BUTTON_CLASS}>{sharingText.accept}</button>
    </div>
  );

  return (
    <ModalWrapper
      isOpen
      onClose={onClose}
      title={sharingText.sharedWithYou(invitation.inviterUsername, folderName)}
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
        {needsFingerprint ? (
          <>
            <p className="text-sm text-gray-600 dark:text-gray-300">{sharingText.inviterFingerprintExplanation(invitation.inviterUsername)}</p>
            <input id="inviter-fingerprint" type="text" className={INPUT_CLASS} value={code} onChange={event => setCode(event.target.value)} placeholder={sharingText.fingerprintPlaceholder} autoFocus />
          </>
        ) : (
          <p className="text-sm text-gray-600 dark:text-gray-300">{sharingText.sharedWithYouHint}</p>
        )}
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </form>
    </ModalWrapper>
  );
};

export default SharedFolderInvitationModal;
