import { apiErrorMessage } from '@aliasvault/client/api/errors/ApiErrorMessage';
import { IncorrectPasswordError, MasterPasswordService, PasswordChangedElsewhereError } from '@aliasvault/client/auth/MasterPasswordService';
import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import { MIN_ACCEPTED_PASSWORD_LENGTH } from '@aliasvault/client/utilities/PasswordStrength';
import { UnlockMethodType } from '@aliasvault/models/webapi';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import Button from '@/entrypoints/popup/components/Button';
import { HeaderIcon, HeaderIconType } from '@/entrypoints/popup/components/Icons/HeaderIcons';
import PasswordStrengthIndicator from '@/entrypoints/popup/components/PasswordStrengthIndicator';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';
import { useVaultSync } from '@/entrypoints/popup/hooks/useVaultSync';

import { logExpected, logFailure } from '@/utils/Diagnostics';

import type { UnlockMethodsResponse } from '@aliasvault/models/webapi';

type PasswordInputProps = {
  id: string;
  label: string;
  value: string;
  setValue: (value: string) => void;
  visible: boolean;
  setVisible: (visible: boolean) => void;
  children?: React.ReactNode;
};

/**
 * Password input with a visibility toggle.
 */
const PasswordInput: React.FC<PasswordInputProps> = ({ id, label, value, setValue, visible, setVisible, children }) => {
  const { t } = useTranslation();

  return (
    <div className="mb-4">
      <label className="block text-gray-700 dark:text-gray-200 font-medium mb-2" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          className="shadow appearance-none border rounded-lg w-full py-2 px-3 pr-10 text-gray-700 dark:text-gray-200 dark:bg-gray-700 dark:border-gray-600 leading-tight focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t('auth.passwordPlaceholder')}
          required
        />
        <button
          type="button"
          className="absolute right-2 top-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          onClick={() => setVisible(!visible)}
          tabIndex={-1}
        >
          <HeaderIcon type={visible ? HeaderIconType.EYE_OFF : HeaderIconType.EYE} className="w-5 h-5 text-gray-400 dark:text-gray-500" />
        </button>
      </div>
      {children}
    </div>
  );
};

/**
 * Change master password settings page.
 */
const ChangePasswordSettings: React.FC = () => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const webApi = useWebApi();
  const { setIsInitialLoading, showLoading, hideLoading } = useLoading();
  const { syncVault } = useVaultSync();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [hasPasskeys, setHasPasskeys] = useState(false);

  useEffect(() => {
    setIsInitialLoading(false);
  }, [setIsInitialLoading]);

  useEffect(() => {
    // Passkeys keep logging in after a password change, so the page reminds the user of them.
    webApi.get<UnlockMethodsResponse>('UnlockMethod')
      .then(response => setHasPasskeys(response.methods.some(method => method.type === UnlockMethodType.Passkey)))
      .catch(err => logExpected('Reading the unlock methods failed', err));
  }, [webApi]);

  /**
   * Map a password change failure onto the message to show.
   * @param err - the error thrown by the change flow
   */
  const errorMessage = (err: unknown): string => {
    if (err instanceof IncorrectPasswordError) {
      return t('common.errors.wrongPassword');
    }
    if (err instanceof PasswordChangedElsewhereError) {
      return t('common.errors.passwordChanged');
    }
    return apiErrorMessage(err, t, t('common.errors.unknownErrorTryAgain'));
  };

  /**
   * Validate the form and run the password change.
   * @param e - the form submit event
   */
  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (dbContext.isOffline) {
      setError(t('common.errors.serverNotAvailable'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('settings.securitySettings.changePassword.passwordsDoNotMatch'));
      return;
    }
    if (newPassword.length < MIN_ACCEPTED_PASSWORD_LENGTH) {
      setError(t('settings.securitySettings.changePassword.passwordTooShort', { minLength: MIN_ACCEPTED_PASSWORD_LENGTH }));
      return;
    }

    try {
      showLoading();
      // The PIN protects the Account Key, which a password change leaves as it is, so PIN unlock keeps working.
      await MasterPasswordService.changePassword(webApi, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(t('settings.securitySettings.changePassword.passwordChangedSuccessfully'));
    } catch (err) {
      logFailure('Password change failed', err);
      setError(errorMessage(err));
    } finally {
      hideLoading();
    }

    // Sync the vault after the password change to ensure everything is up to date both locally and on the server.
    await syncVault();
  };

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.changePassword} title={t('settings.securitySettings.changePassword.changePassword')} description={t('settings.securitySettings.changePassword.description')} />

      {error && <AlertMessage type="error" message={error} />}
      {success && <AlertMessage type="success" message={success} />}
      {dbContext.isOffline && <AlertMessage type="warning" message={t('common.errors.serverNotAvailable')} />}
      {hasPasskeys && <AlertMessage type="warning" message={t('settings.securitySettings.changePassword.passkeysKeepWorking')} />}

      <SettingsGroup>
        <SettingsField>
          <form onSubmit={handleSubmit}>
            <PasswordInput id="current-password" label={t('settings.securitySettings.changePassword.currentPassword')} value={currentPassword} setValue={setCurrentPassword} visible={showCurrentPassword} setVisible={setShowCurrentPassword} />
            <PasswordInput id="new-password" label={t('settings.securitySettings.changePassword.newPassword')} value={newPassword} setValue={setNewPassword} visible={showNewPassword} setVisible={setShowNewPassword}>
              <PasswordStrengthIndicator password={newPassword} />
            </PasswordInput>
            <PasswordInput id="confirm-password" label={t('settings.securitySettings.changePassword.confirmNewPassword')} value={confirmPassword} setValue={setConfirmPassword} visible={showConfirmPassword} setVisible={setShowConfirmPassword} />

            <Button type="submit">
              {t('settings.securitySettings.changePassword.changePassword')}
            </Button>
          </form>
        </SettingsField>
      </SettingsGroup>
    </div>
  );
};

export default ChangePasswordSettings;
