import { apiErrorMessage } from '@aliasvault/client/api/errors/ApiErrorMessage';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { UsernameAvailabilityCheck, type UsernameCheck } from '@aliasvault/client/auth/UsernameAvailabilityCheck';
import { UsernameChangeService } from '@aliasvault/client/auth/UsernameChangeService';
import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import Button from '@/entrypoints/popup/components/Button';
import { FormInput } from '@/entrypoints/popup/components/Forms/FormInput';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useAuth } from '@/entrypoints/popup/context/AuthContext';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';

import { logFailure } from '@/utils/Diagnostics';

type Step = 'choose' | 'confirm' | 'done';

/**
 * Change username page.
 */
const ChangeUsernameSettings: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  const dbContext = useDb();
  const webApi = useWebApi();
  const { setIsInitialLoading, showLoading, hideLoading } = useLoading();

  const [step, setStep] = useState<Step>('choose');
  const [newUsername, setNewUsername] = useState('');
  const [check, setCheck] = useState<UsernameCheck>({ status: 'idle' });
  const [previousUsername, setPreviousUsername] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const currentUsername = auth.username ?? '';

  useEffect(() => {
    setIsInitialLoading(false);
  }, [setIsInitialLoading]);

  const availability = useMemo(() => new UsernameAvailabilityCheck(webApi, setCheck), [webApi]);
  useEffect(() => (): void => availability.cancel(), [availability]);

  const checkedUsername = check.status === 'available' ? check.username : '';
  const canContinue = !dbContext.isOffline && check.status === 'available';
  const canChange = !dbContext.isOffline && acknowledged && password.length > 0;

  /**
   * Keep the typed username and check it once typing pauses.
   * @param value - the typed username
   */
  const onNewUsernameChange = (value: string): void => {
    setNewUsername(value);
    if (!dbContext.isOffline) {
      availability.update(value, currentUsername);
    }
  };

  /**
   * Go to another step, clearing the error of the previous one.
   * @param next - the step to show
   */
  const goTo = (next: Step): void => {
    setError(null);
    setStep(next);
  };

  /**
   * Move on to the confirmation once the server accepted the typed username.
   * @param e - the form submit event
   */
  const continueToConfirm = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!canContinue) {
      return;
    }

    setAcknowledged(false);
    goTo('confirm');
  };

  /**
   * Back to the username field, keeping the typed username but not the password.
   */
  const editUsername = (): void => {
    setPassword('');
    goTo('choose');
  };

  /**
   * Prove the master password and change the username.
   * @param e - the form submit event
   */
  const changeUsername = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!canChange) {
      return;
    }

    setError(null);
    try {
      showLoading();
      const username = await UsernameChangeService.changeUsername(webApi, checkedUsername, async challenge => (await SrpAuthService.prepareCredentials(password, challenge.salt, challenge.encryptionType, challenge.encryptionSettings)).passwordHashString);
      setPreviousUsername(currentUsername);
      await auth.updateUsername(username);
      setPassword('');
      goTo('done');
    } catch (err) {
      logFailure('Username change failed', err);
      setPassword('');
      setError(apiErrorMessage(err, t, t('common.errors.unknownErrorTryAgain')));
    } finally {
      hideLoading();
    }
  };

  /**
   * The old and the new username side by side, with an edit button after the new one when `onEdit` is set.
   * @param from - the username before the change
   * @param onEdit - returns to the username field
   */
  const renderSummary = (from: string, onEdit?: () => void): React.ReactNode => (
    <div id="username-change-summary" className="flex flex-wrap items-center justify-center gap-2 break-all rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-base dark:border-gray-600 dark:bg-gray-700/50">
      <span className="text-gray-500 dark:text-gray-400">{from}</span>
      <span aria-hidden="true" className="text-gray-400">&rarr;</span>
      <span className="font-semibold text-gray-900 dark:text-white">{checkedUsername}</span>
      {onEdit && (
        <button id="edit-new-username" type="button" onClick={onEdit} aria-label={t('common.edit')} title={t('common.edit')} className="p-1 rounded-md text-gray-500 hover:text-primary-600 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-primary-400 dark:hover:bg-gray-600">
          <Icon name="pencil" className="w-4 h-4" />
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.changeUsername} title={t('settings.securitySettings.changeUsername.title')} description={t('settings.securitySettings.changeUsername.description')} />

      {error && <AlertMessage type="error" message={error} />}
      {dbContext.isOffline && <AlertMessage type="warning" message={t('common.errors.serverNotAvailable')} />}

      <SettingsGroup>
        <SettingsField>
          {step === 'choose' && (
            <form onSubmit={continueToConfirm} className="space-y-3">
              <div>
                <p className="text-sm font-medium text-gray-700 dark:text-gray-200">{t('settings.securitySettings.changeUsername.currentUsername')}</p>
                <p id="current-username" className="text-gray-900 dark:text-white break-all">{currentUsername}</p>
              </div>
              <div>
                <FormInput id="new-username" label={t('settings.securitySettings.changeUsername.newUsername')} value={newUsername} onChange={onNewUsernameChange} autoComplete="off" />
                {check.status === 'checking' && <p id="new-username-status" className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('auth.setup.usernameStep.validatingUsernameMessage')}</p>}
                {check.status === 'available' && <p id="new-username-status" className="mt-1 text-sm text-green-600 dark:text-green-400">{t('apiErrors.USERNAME_AVAILABLE')}</p>}
                {check.status === 'unavailable' && <p id="new-username-status" className="mt-1 text-sm text-red-600 dark:text-red-400">{apiErrorMessage(check.error, t, t('common.errors.unknownErrorTryAgain'))}</p>}
              </div>
              <Button type="submit" disabled={!canContinue}>{t('common.continue')}</Button>
            </form>
          )}

          {step === 'confirm' && (
            <form onSubmit={changeUsername} className="space-y-3">
              {renderSummary(currentUsername, editUsername)}
              <div className="text-sm text-gray-600 dark:text-gray-400">
                <p className="mb-2">{t('common.beforeYouContinue')}</p>
                <ul className="list-disc list-inside space-y-2">
                  <li>{t('settings.securitySettings.changeUsername.newUsernameLogin')}</li>
                  <li>{t('settings.securitySettings.changeUsername.otherDevicesSignedOut')}</li>
                  <li>{t('settings.securitySettings.changeUsername.oldUsernameFreed')}</li>
                </ul>
              </div>
              <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
                <input id="acknowledge-username-change" type="checkbox" className="mt-0.5" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
                <span>{t('common.understandAllOfTheAbove')}</span>
              </label>
              <FormInput id="change-username-password" type="password" label={t('auth.passwordPlaceholder')} value={password} onChange={setPassword} autoComplete="current-password" />
              <Button type="submit" disabled={!canChange}>{t('settings.securitySettings.changeUsername.title')}</Button>
            </form>
          )}

          {step === 'done' && (
            <div className="space-y-3">
              <AlertMessage type="success" message={t('settings.securitySettings.changeUsername.usernameChanged', { username: checkedUsername })} />
              {renderSummary(previousUsername)}
              <Button onClick={() => navigate('/settings')}>{t('common.back')}</Button>
            </div>
          )}
        </SettingsField>
      </SettingsGroup>
    </div>
  );
};

export default ChangeUsernameSettings;
