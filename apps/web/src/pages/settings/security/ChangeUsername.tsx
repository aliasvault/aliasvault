import { apiErrorMessage } from '@aliasvault/client/api/errors/ApiErrorMessage';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { UsernameAvailabilityCheck, type UsernameCheck } from '@aliasvault/client/auth/UsernameAvailabilityCheck';
import { UsernameChangeService } from '@aliasvault/client/auth/UsernameChangeService';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import PasswordInputField from '@/components/auth/PasswordInputField';
import SettingsPageHeader from '@/components/settings/SettingsPageHeader';
import Button from '@/components/shared/Button';
import Card from '@/components/shared/Card';
import FormLabel from '@/components/shared/FormLabel';
import InputTextField from '@/components/shared/InputTextField';
import StepProgress from '@/components/shared/StepProgress';
import { useAuth } from '@/context/AuthContext';
import { useLoading } from '@/context/LoadingContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import { usePageTitle } from '@/hooks/usePageTitle';

type Step = 1 | 2 | 3;

const STEP_COUNT = 3;

/**
 * The change username page, a wizard: choose a username the server accepts, review and acknowledge what changes,
 * then confirm with the master password, which the server checks over SRP.
 */
const ChangeUsername: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  const webApi = useWebApi();
  const notifications = useNotifications();
  const { showLoading, hideLoading } = useLoading();

  usePageTitle(t('settings.securitySettings.changeUsername.title'));

  const [step, setStep] = useState<Step>(1);
  const [newUsername, setNewUsername] = useState('');
  const [check, setCheck] = useState<UsernameCheck>({ status: 'idle' });
  const [acknowledged, setAcknowledged] = useState(false);
  const [password, setPassword] = useState('');
  const currentUsername = auth.username ?? '';

  const availability = useMemo(() => new UsernameAvailabilityCheck(webApi, setCheck), [webApi]);
  useEffect(() => (): void => availability.cancel(), [availability]);

  const checkedUsername = check.status === 'available' ? check.username : '';
  const canContinue = check.status === 'available';

  /**
   * Keep the typed username and check it once typing pauses.
   */
  const onNewUsernameChange = (value: string): void => {
    setNewUsername(value);
    availability.update(value, currentUsername);
  };

  /**
   * Step 3 back to the review, forgetting the typed password.
   */
  const backToReview = (): void => {
    setPassword('');
    setStep(2);
  };

  /**
   * Step 1: move on to the review once the server accepted the typed username.
   */
  const continueToReview = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!canContinue) {
      return;
    }

    setAcknowledged(false);
    setStep(2);
  };

  /**
   * Step 3: prove the master password and change the username.
   */
  const changeUsername = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (password.length === 0) {
      return;
    }

    showLoading(t('common.saving'));
    notifications.clearMessages();
    try {
      const username = await UsernameChangeService.changeUsername(webApi, checkedUsername, async challenge => (await SrpAuthService.prepareCredentials(password, challenge.salt, challenge.encryptionType, challenge.encryptionSettings)).passwordHashString);
      await auth.updateUsername(username);
      notifications.addSuccessMessage(t('settings.securitySettings.changeUsername.usernameChanged', { username }));
      navigate('/settings');
    } catch (error) {
      console.error('Username change failed:', error);
      setPassword('');
      notifications.addErrorMessage(apiErrorMessage(error, t, t('common.errors.unknownErrorTryAgain')), true);
    } finally {
      hideLoading();
    }
  };

  const summary = (
    <p id="usernameChangeSummary" className="flex flex-wrap items-center gap-2 break-all text-lg">
      <span className="text-gray-500 dark:text-gray-400">{currentUsername}</span>
      <span aria-hidden="true" className="text-gray-400">&rarr;</span>
      <span className="font-semibold text-gray-900 dark:text-white">{checkedUsername}</span>
    </p>
  );

  return (
    <>
      <SettingsPageHeader icon="changeUsername" title={t('settings.securitySettings.changeUsername.title')} description={t('settings.securitySettings.changeUsername.description')} />

      <Card>
        <StepProgress step={step} total={STEP_COUNT} label={t('common.stepOf', { current: step, total: STEP_COUNT })} />

        {step === 1 && (
          <form onSubmit={continueToReview} className="space-y-4">
            <div>
              <p className="block mb-1 text-sm font-medium text-gray-900 dark:text-white">{t('settings.securitySettings.changeUsername.currentUsername')}</p>
              <p id="currentUsername" className="text-gray-900 dark:text-white break-all">{currentUsername}</p>
            </div>
            <div>
              <FormLabel htmlFor="newUsername">{t('settings.securitySettings.changeUsername.newUsername')}</FormLabel>
              <InputTextField id="newUsername" type="text" value={newUsername} onValueChange={onNewUsernameChange} autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} />
              {check.status === 'checking' && <p id="newUsernameStatus" className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('auth.setup.usernameStep.validatingUsernameMessage')}</p>}
              {check.status === 'available' && <p id="newUsernameStatus" className="mt-2 text-sm text-green-600 dark:text-green-400">{t('apiErrors.USERNAME_AVAILABLE')}</p>}
              {check.status === 'unavailable' && <p id="newUsernameStatus" className="mt-2 text-sm text-red-600 dark:text-red-400">{apiErrorMessage(check.error, t, t('common.errors.unknownErrorTryAgain'))}</p>}
            </div>
            <div className="flex space-x-3">
              <Button type="submit" isDisabled={!canContinue}>{t('common.continue')}</Button>
              <Button type="button" color="secondary" onClick={() => navigate('/settings')}>{t('common.cancel')}</Button>
            </div>
          </form>
        )}

        {step === 2 && (
          <div className="space-y-4">
            {summary}
            <div className="text-sm text-gray-600 dark:text-gray-400">
              <p className="mb-2">{t('common.beforeYouContinue')}</p>
              <ul className="list-disc list-inside space-y-2">
                <li>{t('settings.securitySettings.changeUsername.newUsernameLogin')}</li>
                <li>{t('settings.securitySettings.changeUsername.otherDevicesSignedOut')}</li>
                <li>{t('settings.securitySettings.changeUsername.oldUsernameFreed')}</li>
              </ul>
            </div>
            <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input id="acknowledgeUsernameChange" type="checkbox" className="mt-0.5 h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded dark:bg-gray-700 dark:border-gray-600" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} />
              <span>{t('common.understandAllOfTheAbove')}</span>
            </label>
            <div className="flex space-x-3">
              <Button type="button" isDisabled={!acknowledged} onClick={() => setStep(3)}>{t('common.continue')}</Button>
              <Button type="button" color="secondary" onClick={() => setStep(1)}>{t('common.back')}</Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <form onSubmit={changeUsername} className="space-y-4">
            {summary}
            <p className="text-sm text-gray-600 dark:text-gray-400">{t('settings.securitySettings.changeUsername.confirmDescription')}</p>
            <div>
              <FormLabel htmlFor="password">{t('auth.masterPassword')}</FormLabel>
              <PasswordInputField id="password" value={password} onValueChange={setPassword} placeholder={t('auth.setup.passwordStep.masterPasswordPlaceholder')} autoFocus />
            </div>
            <div className="flex space-x-3">
              <Button type="submit" isDisabled={password.length === 0}>{t('settings.securitySettings.changeUsername.title')}</Button>
              <Button type="button" color="secondary" onClick={backToReview}>{t('common.back')}</Button>
            </div>
          </form>
        )}
      </Card>
    </>
  );
};

export default ChangeUsername;
