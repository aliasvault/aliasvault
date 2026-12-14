import { VaultKeyService } from '@aliasvault/client/auth/VaultKeyService';
import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import Button from '@/entrypoints/popup/components/Button';
import HelpModal from '@/entrypoints/popup/components/Dialogs/HelpModal';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';
import { SettingsGroup, SettingsToggleRow } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';

import { logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import {
  isPinEnabled,
  setupPin,
  removeAndDisablePin,
  isValidPin,
  PIN_MAX_LENGTH,
  isPinLocked,
  InvalidPinFormatError
} from '@/utils/PinUnlockService';

/**
 * Vault unlock method settings page component.
 */
const VaultUnlockSettings: React.FC = () => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { setIsInitialLoading, showLoading, hideLoading } = useLoading();

  const [pinEnabled, setPinEnabled] = useState<boolean | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showPinSetup, setShowPinSetup] = useState<boolean>(false);
  const [pinSetupStep, setPinSetupStep] = useState<number>(1); // 1 = enter, 2 = confirm
  const [newPin, setNewPin] = useState<string>('');
  const [confirmPin, setConfirmPin] = useState<string>('');
  const [isLocked, setIsLocked] = useState<boolean>(false);

  /**
   * Load PIN settings.
   */
  const loadSettings = useCallback(async (): Promise<void> => {
    try {
      const [enabled, locked] = await Promise.all([
        isPinEnabled(),
        isPinLocked()
      ]);

      setPinEnabled(enabled);
      setIsLocked(locked);
      setIsInitialLoading(false);
    } catch (err: unknown) {
      logFailure('Failed to load PIN settings', err);
      setError(t('common.errors.unknownErrorTryAgain'));
      setIsInitialLoading(false);
    }
  }, [setIsInitialLoading, t]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  /**
   * Handle enable PIN - show setup modal.
   */
  const handleEnablePin = (): void => {
    setError(null);
    setSuccess(null);

    // Check if we have the encryption key in memory
    if (!dbContext.dbAvailable) {
      setError(t('common.errors.unknownErrorTryAgain'));
      return;
    }

    setPinSetupStep(1);
    setNewPin('');
    setConfirmPin('');
    setShowPinSetup(true);
  };

  /**
   * Close the PIN setup modal and reset its state.
   */
  const closePinSetup = (): void => {
    setShowPinSetup(false);
    setPinSetupStep(1);
    setNewPin('');
    setConfirmPin('');
    setError(null);
  };

  /**
   * Handle PIN setup submission (step 1: enter PIN).
   */
  const handlePinSetupNext = (e: React.FormEvent): void => {
    e.preventDefault();
    setError(null);

    // Validate PIN format
    if (!isValidPin(newPin)) {
      setError(t('settings.unlockMethod.invalidPinFormat'));
      return;
    }

    // Move to confirmation step
    setPinSetupStep(2);
  };

  /**
   * Handle PIN setup submission (step 2: confirm PIN).
   */
  const handlePinSetupSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    // Validate PIN confirmation
    if (newPin !== confirmPin) {
      setError(t('settings.unlockMethod.pinMismatch'));
      return;
    }

    setShowPinSetup(false);

    try {
      showLoading();
      const accountKey = await VaultKeyService.getSessionAccountKey();

      if (!accountKey) {
        setError(t('common.errors.unknownErrorTryAgain'));
        hideLoading();
        return;
      }

      /* Setup PIN with the Account Key */
      await setupPin(newPin, accountKey);

      /*
       * Mark PIN as the last-used unlock method so the unlock screen defaults to
       * the PIN prompt next time. Otherwise a previous password unlock would keep
       * the password screen as the default even though the user just enabled PIN.
       */
      await LocalPreferencesService.setLastUsedUnlockMethod('pin');

      setPinEnabled(true);
      setPinSetupStep(1);
      setNewPin('');
      setConfirmPin('');
      setSuccess(t('settings.vaultUnlockSettings.pinEnabled'));
      hideLoading();
    } catch (err: unknown) {
      logFailure('Failed to enable PIN', err);

      if (err instanceof InvalidPinFormatError) {
        setError(t('settings.unlockMethod.invalidPinFormat'));
      } else {
        setError(t('common.errors.unknownErrorTryAgain'));
      }

      hideLoading();
    }
  };

  /**
   * Handle disable PIN.
   */
  const handleDisablePin = async (): Promise<void> => {
    setError(null);
    setSuccess(null);

    try {
      showLoading();
      await removeAndDisablePin();
      setPinEnabled(false);
      setIsLocked(false);
      hideLoading();
    } catch (err: unknown) {
      logFailure('Failed to disable PIN', err);
      setError(t('common.errors.unknownErrorTryAgain'));
      hideLoading();
    }
  };

  return (
    <>
      <div className="space-y-6">
        <SettingsPageHeader icon={SETTINGS_ICONS.vaultUnlock} title={t('settings.vaultUnlock')} description={t('settings.unlockMethod.introText')} />

        {error && <AlertMessage type="error" message={error} />}
        {success && <AlertMessage type="success" message={success} />}
        {isLocked && <AlertMessage type="warning" message={t('settings.unlockMethod.pinLocked')} />}

        {/* Rendered once loaded, so the PIN switch does not flip from off to on. */}
        {pinEnabled !== undefined && (
          <SettingsGroup>
            <SettingsToggleRow
              id="pin-toggle"
              icon="hashtag"
              label={t('settings.vaultUnlockSettings.pin')}
              labelSuffix={<HelpModal title={t('common.notice')} content={t('settings.unlockMethod.pinSecurityWarning')} />}
              description={t('settings.unlockMethod.pinDescription')}
              checked={pinEnabled && !isLocked}
              onChange={pinEnabled && !isLocked ? handleDisablePin : handleEnablePin}
            />
            <SettingsToggleRow icon="lock-closed" label={t('auth.masterPassword')} checked disabled />
          </SettingsGroup>
        )}
      </div>

      {/* PIN Setup Modal */}
      <ModalWrapper isOpen={showPinSetup} onClose={closePinSetup} bodyClassName="p-6">
        {/* Step 1: Enter PIN */}
        {pinSetupStep === 1 && (
          <>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 pr-8">
              {t('settings.unlockMethod.setupPin')}
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              {t('settings.unlockMethod.enterNewPinDescription')}
            </p>
            <form onSubmit={handlePinSetupNext}>
              <div className="mb-4">
                <input
                  type="password"
                  maxLength={PIN_MAX_LENGTH}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-center text-2xl tracking-widest"
                  autoFocus
                />
              </div>
              {error && <AlertMessage type="error" message={error} className="mb-4" />}
              <Button type="submit">
                {t('common.next')}
              </Button>
            </form>
          </>
        )}

        {/* Step 2: Confirm PIN */}
        {pinSetupStep === 2 && (
          <>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 pr-8">
              {t('settings.unlockMethod.confirmPin')}
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              {t('settings.unlockMethod.confirmPinDescription')}
            </p>
            <form onSubmit={handlePinSetupSubmit}>
              <div className="mb-4">
                <input
                  type="password"
                  maxLength={PIN_MAX_LENGTH}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-center text-2xl tracking-widest"
                  autoFocus
                />
              </div>
              {error && <AlertMessage type="error" message={error} className="mb-4" />}
              <Button type="submit">
                {t('common.confirm')}
              </Button>
            </form>
          </>
        )}
      </ModalWrapper>
    </>
  );
};

export default VaultUnlockSettings;
