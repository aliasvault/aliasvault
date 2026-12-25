import { AccountDeletionService } from '@aliasvault/client/auth/AccountDeletionService';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import { CapabilityKeys, DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH } from '@aliasvault/models/webapi';
import React, { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import Alert from '@/entrypoints/popup/components/Alert';
import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import ModalActions, { ModalButton } from '@/entrypoints/popup/components/Dialogs/ModalActions';
import { FormInput } from '@/entrypoints/popup/components/Forms/FormInput';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import StepProgress from '@/entrypoints/popup/components/StepProgress';
import { useApp } from '@/entrypoints/popup/context/AppContext';
import { useAuth } from '@/entrypoints/popup/context/AuthContext';
import { useCapabilities } from '@/entrypoints/popup/context/CapabilityContext';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';

import { logFailure } from '@/utils/Diagnostics';

import type { DeleteAccountInitiateRequest, DeleteAccountInitiateResponse, DeleteAccountRequest } from '@aliasvault/models/webapi';

const STEP_COUNT = 2;

/**
 * Delete account page: confirm the username, then prove the password over SRP and delete.
 */
const DeleteAccountSettings: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const app = useApp();
  const auth = useAuth();
  const dbContext = useDb();
  const webApi = useWebApi();
  const { setIsInitialLoading, showLoading, hideLoading } = useLoading();
  const hasCapability = useCapabilities();

  const [step, setStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const currentUsername = app.username ?? '';
  const usernameMatches = currentUsername.length > 0 && username.trim().toLowerCase() === currentUsername.toLowerCase();

  useEffect(() => {
    setIsInitialLoading(false);
  }, [setIsInitialLoading]);

  /**
   * First step: continue once the typed username matches the account and the server allows the deletion.
   * @param e - the form submit event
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
   * @param e - the form submit event
   */
  const deleteAccountConfirmed = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (password.length === 0) {
      return;
    }
    setError(null);

    try {
      showLoading();
      const initiate = await webApi.post<DeleteAccountInitiateRequest, DeleteAccountInitiateResponse>('auth/delete-account/initiate', { username: currentUsername });
      const prepared = await SrpAuthService.prepareCredentials(password, initiate.salt, initiate.encryptionType, initiate.encryptionSettings);
      const proof = await SrpAuthService.deriveClientProof(initiate.salt, initiate.srpIdentity, prepared.passwordHashString, initiate.serverEphemeral);
      await webApi.post<DeleteAccountRequest, unknown>('auth/delete-account/confirm', { username: currentUsername, clientPublicEphemeral: proof.clientPublicEphemeral, clientSessionProof: proof.clientSessionProof, feedbackComment: feedback.trim() || undefined }, false);
      await auth.clearAuthUserInitiated();
    } catch (err) {
      logFailure('Account deletion failed', err);
      setError(AccountDeletionService.errorMessage(err, t, t('settings.securitySettings.deleteAccount.errorProcessingRequest')));
    } finally {
      hideLoading();
    }
  };

  const header = <SettingsPageHeader icon={SETTINGS_ICONS.deleteAccount} title={t('settings.securitySettings.deleteAccount.deleteAccount')} />;

  // The server refuses to delete the account, so there is nothing to confirm.
  if (refusal) {
    return (
      <div className="space-y-6">
        {header}
        <AlertMessage type="error" message={refusal} />
        <ModalActions>
          <ModalButton variant="secondary" onClick={() => setRefusal(null)}>{t('common.back')}</ModalButton>
        </ModalActions>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      {error && <AlertMessage type="error" message={error} />}
      {dbContext.isOffline && <AlertMessage type="warning" message={t('common.errors.serverNotAvailable')} />}

      <SettingsGroup>
        <SettingsField>
          <StepProgress step={step} total={STEP_COUNT} label={t('common.stepProgress', { current: step, total: STEP_COUNT })} />

          {step === 1 ? (
            <form onSubmit={(e) => void continueToPassword(e)} className="space-y-4">
              <Alert variant="danger" icon>{t('settings.securitySettings.deleteAccount.permanentActionWarning')}</Alert>
              <div className="text-sm text-gray-600 dark:text-gray-400">
                <p className="mb-2">{t('common.beforeYouContinue')}</p>
                <ul className="list-disc list-inside space-y-1">
                  <li>{t('settings.securitySettings.deleteAccount.warningVaults')}</li>
                  <li>{t('settings.securitySettings.deleteAccount.warningAliasesUnusable')}</li>
                  <li>{t('settings.securitySettings.deleteAccount.warningRecovery')}</li>
                </ul>
              </div>
              <FormInput
                id="delete-account-username"
                label={<Trans i18nKey="settings.securitySettings.deleteAccount.typeUsernameToConfirm" values={{ username: currentUsername }} components={{ bold: <code className="rounded bg-gray-100 px-1 py-0.5 font-mono font-semibold text-gray-900 break-all dark:bg-gray-700 dark:text-white" /> }} />}
                value={username}
                onChange={setUsername}
                autoComplete="off"
              />
              {hasCapability(CapabilityKeys.AccountDeletionFeedback) && (
                <div>
                  <FormInput id="delete-account-feedback" label={t('settings.securitySettings.deleteAccount.feedbackLabel')} value={feedback} onChange={setFeedback} multiline rows={3} maxLength={DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH} />
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('settings.securitySettings.deleteAccount.feedbackDescription')}</p>
                </div>
              )}
              <ModalActions>
                <ModalButton variant="secondary" onClick={() => navigate('/settings/security')}>{t('common.cancel')}</ModalButton>
                <ModalButton type="submit" variant="danger" disabled={dbContext.isOffline || !usernameMatches} isLoading={isChecking}>{t('common.continue')}</ModalButton>
              </ModalActions>
            </form>
          ) : (
            <form onSubmit={deleteAccountConfirmed} className="space-y-4">
              <Alert variant="danger" icon>{t('settings.securitySettings.deleteAccount.finalWarning')}</Alert>
              <FormInput id="delete-account-password" type="password" label={t('auth.passwordPlaceholder')} value={password} onChange={setPassword} autoComplete="current-password" />
              <ModalActions>
                <ModalButton variant="secondary" onClick={() => setStep(1)}>{t('common.back')}</ModalButton>
                <ModalButton type="submit" variant="danger" disabled={dbContext.isOffline || password.length === 0}>{t('settings.securitySettings.deleteAccount.deleteMyAccount')}</ModalButton>
              </ModalActions>
            </form>
          )}
        </SettingsField>
      </SettingsGroup>
    </div>
  );
};

export default DeleteAccountSettings;
