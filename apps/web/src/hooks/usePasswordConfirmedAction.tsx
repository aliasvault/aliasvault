import { apiErrorCodeOf } from '@aliasvault/client/api/errors/ApiRequestError';
import { verifyMasterPassword } from '@aliasvault/client/auth/MasterPasswordCheck';
import { MasterPasswordService } from '@aliasvault/client/auth/MasterPasswordService';
import { sharingFailureMessage } from '@aliasvault/client/sharing/SharingErrors';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import PasswordConfirmationModal from '@/components/shared/PasswordConfirmationModal';
import { useLoading } from '@/context/LoadingContext';

import type { SrpChallengeResponder } from '@aliasvault/client/sharing/SharingService';

/**
 * An action the server confirms with the master password.
 */
export type PasswordConfirmedAction = {
  title: string;
  /** The text of the prompt; without one it only asks for the master password. */
  description?: string;
  /** Check the password on this device first, for an action that changes something before the server checks it. */
  checkLocallyFirst?: boolean;
  /** Run the action, answering the server's SRP challenge with the entered password. */
  perform: (answerChallenge: SrpChallengeResponder) => Promise<void>;
  /** What follows once the action succeeded. */
  onDone: () => Promise<void> | void;
};

/**
 * A master password prompt for actions the server confirms with it. A wrong password keeps the prompt open.
 * @returns `askPassword` to open the prompt for an action, and the prompt element to render.
 */
export function usePasswordConfirmedAction(): { askPassword: (action: PasswordConfirmedAction) => void; passwordModal: React.ReactNode } {
  const { t } = useTranslation();
  const { showLoading, hideLoading } = useLoading();
  const [pending, setPending] = useState<PasswordConfirmedAction | null>(null);
  const [error, setError] = useState('');

  /**
   * Open the prompt for an action.
   * @param action - the action to run once the password is entered.
   */
  const askPassword = (action: PasswordConfirmedAction): void => {
    setError('');
    setPending(action);
  };

  /**
   * Run the pending action with the entered master password.
   * @param password - the entered master password.
   */
  const run = async (password: string): Promise<void> => {
    const action = pending;
    if (!action) {
      return;
    }

    showLoading();
    try {
      if (action.checkLocallyFirst && !await verifyMasterPassword(password)) {
        setError(t('common.errors.wrongPassword'));
        return;
      }
      await action.perform(async challenge => (await MasterPasswordService.answerSrpChallenge(challenge, password)).proof);
    } catch (actionError) {
      setError(apiErrorCodeOf(actionError) === 'PASSWORD_MISMATCH' ? t('common.errors.wrongPassword') : sharingFailureMessage(actionError, t));
      return;
    } finally {
      hideLoading();
    }

    setPending(null);
    await action.onDone();
  };

  const passwordModal = (
    <PasswordConfirmationModal
      isOpen={pending !== null}
      title={pending?.title ?? ''}
      description={pending?.description ?? t('auth.setup.passwordStep.masterPasswordPlaceholder')}
      errorMessage={error}
      onPasswordSubmitted={password => void run(password)}
      onClose={() => setPending(null)}
    />
  );

  return { askPassword, passwordModal };
}
