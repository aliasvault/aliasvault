import { AccountDeletionService } from '@aliasvault/client/auth/AccountDeletionService';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { CapabilityKeys, DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH } from '@aliasvault/models/webapi';
import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import AlertMessageError from '@/components/alerts/AlertMessageError';
import MessageWarning from '@/components/alerts/MessageWarning';
import PasswordInputField from '@/components/auth/PasswordInputField';
import SettingsPageHeader from '@/components/settings/SettingsPageHeader';
import Card from '@/components/shared/Card';
import FormLabel from '@/components/shared/FormLabel';
import InputTextField from '@/components/shared/InputTextField';
import ModalActions, { ModalButton } from '@/components/shared/ModalActions';
import StepProgress from '@/components/shared/StepProgress';
import { useAuth } from '@/context/AuthContext';
import { useCapabilities } from '@/context/CapabilityContext';
import { useLoading } from '@/context/LoadingContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import { usePageTitle } from '@/hooks/usePageTitle';

import type { DeleteAccountInitiateRequest, DeleteAccountInitiateResponse, DeleteAccountRequest } from '@aliasvault/models/webapi';

const STEP_COUNT = 2;

/**
 * The delete account page: confirm the username, then prove the password over SRP and delete.
 */
const DeleteAccount: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  const webApi = useWebApi();
  const notifications = useNotifications();
  const { showLoading, hideLoading } = useLoading();
  const hasCapability = useCapabilities();

  usePageTitle(t('settings.securitySettings.deleteAccount.deleteAccount'));

  const [step, setStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const currentUsername = auth.username ?? '';
  const usernameMatches = currentUsername.length > 0 && username.trim().toLowerCase() === currentUsername.toLowerCase();

  /**
   * First step: continue once the typed username matches the account and the server allows the deletion.
   */
  const continueToPassword = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!usernameMatches) {
      return;
    }
    setIsChecking(true);
    const message = await AccountDeletionService.getRefusal(webApi, t, t('settings.securitySettings.deleteAccount.errorProcessingRequest'));
    setIsChecking(false);
    setRefusal(message);
    if (!message) {
      setStep(2);
    }
  };

  /**
   * Second step: prove the password and delete the account.
   */
  const deleteAccountConfirmed = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (password.length === 0) {
      return;
    }
    showLoading(t('settings.securitySettings.deleteAccount.deletingAccount'));
    notifications.clearMessages();
    try {
      const initiate = await webApi.post<DeleteAccountInitiateRequest, DeleteAccountInitiateResponse>('auth/delete-account/initiate', { username: currentUsername });
      const prepared = await SrpAuthService.prepareCredentials(password, initiate.salt, initiate.encryptionType, initiate.encryptionSettings);
      const proof = await SrpAuthService.deriveClientProof(initiate.salt, initiate.srpIdentity, prepared.passwordHashString, initiate.serverEphemeral);
      await webApi.post<DeleteAccountRequest, unknown>('auth/delete-account/confirm', { username: currentUsername, clientPublicEphemeral: proof.clientPublicEphemeral, clientSessionProof: proof.clientSessionProof, feedbackComment: feedback.trim() || undefined }, false);
      navigate('/user/logout');
    } catch (error) {
      console.error('Account deletion failed:', error);
      notifications.addErrorMessage(AccountDeletionService.errorMessage(error, t, t('settings.securitySettings.deleteAccount.errorProcessingRequest')), true);
    } finally {
      hideLoading();
    }
  };

  const header = <SettingsPageHeader icon="deleteAccount" title={t('settings.securitySettings.deleteAccount.deleteAccount')} description={t('settings.securitySettings.deleteAccountSection.description')} />;

  // The server refuses to delete the account, so there is nothing to confirm.
  if (refusal) {
    return (
      <>
        {header}
        <Card>
          <div className="space-y-5">
            <AlertMessageError message={refusal} hasTopMargin={false} />
            <ModalActions>
              <ModalButton variant="secondary" onClick={() => setRefusal(null)}>{t('common.back')}</ModalButton>
            </ModalActions>
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
      {header}

      <Card>
        <StepProgress step={step} total={STEP_COUNT} label={t('common.stepProgress', { current: step, total: STEP_COUNT })} className="mb-5" />

        {step === 1 ? (
          <form onSubmit={(e) => void continueToPassword(e)} className="space-y-5">
            <MessageWarning message={t('settings.securitySettings.deleteAccount.permanentActionWarning')} />
            <div className="text-sm text-gray-600 dark:text-gray-400">
              <p className="mb-2">{t('common.beforeYouContinue')}</p>
              <ul className="list-disc list-inside space-y-2">
                <li>{t('settings.securitySettings.deleteAccount.warningVaults')}</li>
                <li>{t('settings.securitySettings.deleteAccount.warningAliasesUnusable')}</li>
                <li>{t('settings.securitySettings.deleteAccount.warningRecovery')}</li>
              </ul>
            </div>
            <div>
              <FormLabel htmlFor="username">
                <Trans i18nKey="settings.securitySettings.deleteAccount.typeUsernameToConfirm" values={{ username: currentUsername }} components={{ bold: <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono font-semibold break-all dark:bg-gray-700" /> }} />
              </FormLabel>
              <InputTextField id="username" type="text" value={username} onValueChange={setUsername} autoComplete="off" autoCapitalize="none" spellCheck={false} />
            </div>
            {hasCapability(CapabilityKeys.AccountDeletionFeedback) && (
              <div>
                <FormLabel htmlFor="feedback">{t('settings.securitySettings.deleteAccount.feedbackLabel')}</FormLabel>
                <textarea id="feedback" rows={3} maxLength={DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH} value={feedback} onChange={(e) => setFeedback(e.target.value)} className="bg-gray-50 border border-gray-300 text-gray-900 sm:text-sm rounded-lg focus:ring-primary-500 focus:border-primary-500 block w-full p-2.5 dark:bg-gray-700 dark:border-gray-600 dark:text-white dark:focus:ring-primary-500 dark:focus:border-primary-500" />
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('settings.securitySettings.deleteAccount.feedbackDescription')}</p>
              </div>
            )}
            <ModalActions>
              <ModalButton variant="secondary" onClick={() => navigate('/settings/security')}>{t('common.cancel')}</ModalButton>
              <ModalButton type="submit" variant="danger" disabled={!usernameMatches} isLoading={isChecking}>{t('common.continue')}</ModalButton>
            </ModalActions>
          </form>
        ) : (
          <form onSubmit={deleteAccountConfirmed} className="space-y-5">
            <MessageWarning message={t('settings.securitySettings.deleteAccount.finalWarning')} />
            <div>
              <FormLabel htmlFor="password">{t('auth.passwordPlaceholder')}</FormLabel>
              <PasswordInputField id="password" value={password} onValueChange={setPassword} autoFocus />
            </div>
            <ModalActions>
              <ModalButton variant="secondary" onClick={() => setStep(1)}>{t('common.back')}</ModalButton>
              <ModalButton type="submit" variant="danger" disabled={password.length === 0}>{t('settings.securitySettings.deleteAccount.deleteMyAccount')}</ModalButton>
            </ModalActions>
          </form>
        )}
      </Card>
    </>
  );
};

export default DeleteAccount;
