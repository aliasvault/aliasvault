import { apiErrorMessage } from '@aliasvault/client/api/errors/ApiErrorMessage';
import { isWebAuthnCancel, WebAuthnNotSupportedError } from '@aliasvault/client/auth/WebAuthn';
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import RingLoadingIndicator from '@/components/loading/RingLoadingIndicator';
import Button from '@/components/shared/Button';
import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import InputTextField from '@/components/shared/InputTextField';
import PasswordConfirmationStep from '@/components/shared/PasswordConfirmationStep';
import StepProgress from '@/components/shared/StepProgress';
import { useWebApi } from '@/context/WebApiContext';
import { confirmWithPassword } from '@/hooks/usePasswordConfirmedAction';
import { PasskeyUnlockService } from '@/utils/PasskeyUnlockService';

import type { UnlockMethodsResponse } from '@aliasvault/models/webapi';

/**
 * `name`, or `name (2)`, `name (3)` and so on when the name is taken: names are unique per account.
 */
const uniqueName = (name: string, taken: string[]): string => {
  let candidate = name;
  for (let n = 2; taken.includes(candidate); n++) {
    candidate = `${name} (${n})`;
  }
  return candidate;
};

type Stage = 'name' | 'password' | 'working' | 'again';

type PasskeyUnlockWizardProps = {
  /** The names of the passkeys already added. */
  existingNames: string[];
  onAdded: (methods: UnlockMethodsResponse) => void;
  onClose: () => void;
};

/**
 * Adds a passkey unlock method: name the passkey, confirm with the master password, then create the passkey in the browser.
 * Mount it to open it.
 */
const PasskeyUnlockWizard: React.FC<PasskeyUnlockWizardProps> = ({ existingNames, onAdded, onClose }) => {
  const { t } = useTranslation();
  const webApi = useWebApi();
  const [stage, setStage] = useState<Stage>('name');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  /** The pending wait for the second use of the authenticator: Continue resolves it, closing rejects it. */
  const secondPrompt = useRef<{ resolve: () => void; reject: (reason: unknown) => void } | null>(null);

  /**
   * Ask the user to use the authenticator once more, and wait until they press Continue.
   */
  const waitForSecondPrompt = (): Promise<void> => new Promise((resolve, reject) => {
    secondPrompt.current = { resolve, reject };
    setStage('again');
  });

  /**
   * The message for a failed enrollment other than a wrong password; none when the user cancelled the browser prompt.
   */
  const enrollFailureMessage = (enrollError: unknown): string => {
    if (enrollError instanceof WebAuthnNotSupportedError) {
      return t('settings.securitySettings.passkeyUnlock.webAuthnNotSupportedError');
    }
    if (isWebAuthnCancel(enrollError)) {
      return '';
    }
    console.error('Failed to add a passkey unlock method:', enrollError);
    return apiErrorMessage(enrollError, t, t('common.errors.unknownErrorTryAgain'));
  };

  /**
   * Prove the master password, create the passkey and store it; a failure returns to the password step.
   */
  const add = async (): Promise<void> => {
    setStage('working');
    setError('');
    const failure = await confirmWithPassword(password, async answerChallenge => {
      onAdded(await PasskeyUnlockService.enroll(webApi, uniqueName(name.trim(), existingNames), answerChallenge, waitForSecondPrompt));
    }, enrollFailureMessage, t);
    if (failure !== null) {
      setStage('password');
      setError(failure);
    }
  };

  /**
   * The primary action of the current step, also run on Enter.
   */
  const confirm = (): void => {
    if (stage === 'name' && name.trim().length > 0) {
      setStage('password');
    } else if (stage === 'password' && password.length > 0) {
      void add();
    } else if (stage === 'again') {
      setStage('working');
      secondPrompt.current?.resolve();
    }
  };

  /**
   * Close, unless the passkey is being created; a pending second use of the authenticator is cancelled.
   */
  const close = (): void => {
    if (stage === 'working') {
      return;
    }
    secondPrompt.current?.reject(new DOMException('The operation was cancelled.', 'NotAllowedError'));
    onClose();
  };

  const footer = (
    <>
      {stage === 'name' && <Button id="passkey-unlock-next" isDisabled={name.trim().length === 0} onClick={confirm}>{t('common.next')}</Button>}
      {(stage === 'password' || stage === 'working') && <Button id="passkey-unlock-confirm" isDisabled={stage === 'working' || password.length === 0} onClick={confirm}>{t('settings.securitySettings.passkeyUnlock.addButton')}</Button>}
      {stage === 'again' && <Button id="passkey-unlock-continue" onClick={confirm}>{t('common.continue')}</Button>}
      {stage === 'password' || stage === 'working'
        ? <Button color="secondary" isDisabled={stage === 'working'} onClick={() => setStage('name')}>{t('common.back')}</Button>
        : <Button color="secondary" onClick={close}>{t('common.cancel')}</Button>}
    </>
  );

  return (
    <FormModal
      isOpen={true}
      title={t('settings.securitySettings.passkeyUnlock.addButton')}
      icon={<Icon name="user-key-lucide" className="h-6 w-6 text-primary-600 dark:text-primary-400" />}
      closeOnOverlayClick={false}
      closeOnEscape={stage !== 'working'}
      footerContent={footer}
      onClose={close}
      onConfirm={confirm}>
      <StepProgress step={stage === 'name' ? 1 : 2} total={2} label={stage === 'name' ? t('items.itemName') : t('auth.masterPassword')} />

      {stage === 'name' && (
        <InputTextField id="passkey-unlock-name" value={name} onValueChange={setName} placeholder={t('settings.securitySettings.passkeyUnlock.namePlaceholder')} maxLength={100} autoFocus />
      )}

      {stage === 'password' && (
        <PasswordConfirmationStep id="passkey-unlock-password" description={t('settings.securitySettings.passkeyUnlock.passwordDescription')} value={password} onValueChange={setPassword} errorMessage={error} />
      )}

      {stage === 'working' && <RingLoadingIndicator icon="user-key-lucide" label={t('common.loading')} className="py-10" />}

      {stage === 'again' && <p className="text-sm text-gray-600 dark:text-gray-300">{t('settings.securitySettings.passkeyUnlock.confirmPrompt')}</p>}
    </FormModal>
  );
};

export default PasskeyUnlockWizard;
