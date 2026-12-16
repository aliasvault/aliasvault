import { ClientUpgradeRequiredError } from '@aliasvault/client/api/errors/ClientUpgradeRequiredError';
import { ServerUpdateRequiredError } from '@aliasvault/client/api/errors/ServerUpdateRequiredError';
import { VaultVersionIncompatibleError } from '@aliasvault/client/api/errors/VaultVersionIncompatibleError';
import { describeAuthError, formatErrorMessage } from '@aliasvault/client/auth/AuthErrorMessage';
import { hasPasskeyUnlock, unlockWithPasskey } from '@aliasvault/client/auth/PasskeyUnlock';
import { UnlockMethodCache } from '@aliasvault/client/auth/UnlockMethodCache';
import { VaultKeyService } from '@aliasvault/client/auth/VaultKeyService';
import { isWebAuthnCancel, WebAuthnNotSupportedError } from '@aliasvault/client/auth/WebAuthn';
import { logoutReasonKey } from '@aliasvault/client/sync/VaultSync';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import Button from '@/entrypoints/popup/components/Button';
import LogoutConfirmModal from '@/entrypoints/popup/components/Dialogs/LogoutConfirmModal';
import MobileUnlockModal from '@/entrypoints/popup/components/Dialogs/MobileUnlockModal';
import HeaderButton from '@/entrypoints/popup/components/HeaderButton';
import { HeaderIcon, HeaderIconType } from '@/entrypoints/popup/components/Icons/HeaderIcons';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import LoadingSpinner from '@/entrypoints/popup/components/LoadingSpinner';
import UsernameAvatar from '@/entrypoints/popup/components/Unlock/UsernameAvatar';
import { useApp } from '@/entrypoints/popup/context/AppContext';
import { useAuth } from '@/entrypoints/popup/context/AuthContext';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useHeaderButtons } from '@/entrypoints/popup/context/HeaderButtonsContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';
import { useFinishBackgroundAuth } from '@/entrypoints/popup/hooks/useFinishBackgroundAuth';
import { PopoutUtility } from '@/entrypoints/popup/utils/PopoutUtility';

import { logExpected, logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import { PASSKEY_UNLOCK_SUPPORTED } from '@/utils/PasskeyUnlockSupport';
import { getPinLength, isPinEnabled, resetFailedAttempts } from '@/utils/PinUnlockService';
import type { BackgroundAuthResult } from '@/utils/types/messaging/BackgroundAuthResult';

import { vaultStateEvents } from '@/events/VaultStateEvents';

import type { MobileLoginResult } from '@aliasvault/client/auth/MobileLoginService';

/**
 * Concrete unlock screens the page can render. Mobile-app unlock is shown
 * as a modal on top of one of these screens, not as its own mode.
 */
type UnlockMode = 'pin' | 'password';

/**
 * Unified unlock page that handles PIN, password, and mobile-app unlock.
 */
const Unlock: React.FC = () => {
  const { t } = useTranslation();
  const app = useApp();
  const authContext = useAuth();
  const dbContext = useDb();
  const navigate = useNavigate();
  const { setHeaderButtons } = useHeaderButtons();

  const webApi = useWebApi();
  const finishBackgroundAuth = useFinishBackgroundAuth();

  /**
   * True while this page waits for a background unlock, so its own unlock does not trigger the cross-window reload.
   */
  const authInFlightRef = useRef(false);

  // Unlock mode state
  const [unlockMode, setUnlockMode] = useState<UnlockMode>('password');
  const [pinAvailable, setPinAvailable] = useState<boolean>(false);
  const [passkeyAvailable, setPasskeyAvailable] = useState<boolean>(false);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  // Password unlock state
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Brute force protection constants
  const MAX_PASSWORD_ATTEMPTS = 10;
  const PASSWORD_WARNING_THRESHOLD = 5;

  // PIN unlock state
  const [pin, setPin] = useState('');
  const [pinLength, setPinLength] = useState<number>(6);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Common state
  const [error, setError] = useState<string | null>(null);
  const { showLoading, hideLoading, setIsInitialLoading } = useLoading();

  // Mobile-unlock modal state
  const [showMobileUnlockModal, setShowMobileUnlockModal] = useState(false);

  // Logout confirmation state
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  /**
   * Make status call to API which acts as health check.
   * Updates dbContext.isOffline state and returns the result.
   * Returns { online: boolean, error: string | null }
   */
  const checkStatus = async () : Promise<{ online: boolean; error: string | null }> => {
    try {
      const statusResponse = await webApi.getStatus();

      // Server is offline (network error) - this is OK for unlock, we can use local vault
      if (statusResponse.serverVersion === '0.0.0') {
        setIsInitialLoading(false);
        await dbContext.setIsOffline(true);
        return { online: false, error: null };
      }

      const statusError = webApi.validateStatusResponse(statusResponse);
      if (statusError !== null) {
        await app.logout(t(logoutReasonKey(statusError)));
        return { online: false, error: statusError };
      }

      setIsInitialLoading(false);
      await dbContext.setIsOffline(false);
      return { online: true, error: null };
    } catch (err) {
      // Server refused this client version.
      if (err instanceof ClientUpgradeRequiredError) {
        setIsInitialLoading(false);
        await app.logout(t('common.errors.clientNotSupported'));
        return { online: false, error: 'clientVersionNotSupported' };
      }

      /**
       * The server is not compatible with this client (e.g. has not been updated to include V2 API required for manifest-v1 migration).
       * Disable offline mode and let the main app UI explain the issue.
       */
      if (err instanceof ServerUpdateRequiredError) {
        setIsInitialLoading(false);
        await dbContext.setIsOffline(false);
        return { online: false, error: null };
      }

      /**
       * Non-network errors (e.g., session expired, auth failures) are thrown by getStatus().
       * The logout event is already emitted by the WebApiService, so we just return an error
       * and don't set offline mode since the server is reachable.
       */
      setIsInitialLoading(false);
      return { online: false, error: 'sessionExpired' };
    }
  };

  /**
   * Initialize unlock page - check status and PIN availability
   */
  useEffect(() => {
    /**
     * Initialize unlock page - check status and PIN availability
     */
    const initialize = async (): Promise<void> => {
      // Pick up an unlock the background is still running because the popup was closed mid-unlock.
      const pending = await runBackgroundAuth(() => sendMessage('AUTH_AWAIT_PENDING'));
      if (pending?.status === 'success') {
        return;
      }

      const [pinEnabled, pinLength, lastUsed, passkeyEnabled] = await Promise.all([
        isPinEnabled(),
        getPinLength(),
        LocalPreferencesService.getLastUsedUnlockMethod(),
        PASSKEY_UNLOCK_SUPPORTED ? hasPasskeyUnlock() : false,
      ]);

      setPinAvailable(pinEnabled);
      setPasskeyAvailable(passkeyEnabled);
      setPinLength(pinLength || 6);

      /*
       * Pick the initial screen from the last-used method, falling back to
       * PIN-if-enabled, else password. This is done before the (potentially
       * slow) status check so the correct unlock UI is in place by the time the
       * loading spinner is dismissed - otherwise the password screen flashes
       * briefly before switching to PIN.
       */
      const baseScreen: UnlockMode = pinEnabled ? 'pin' : 'password';
      if (lastUsed === 'pin' && pinEnabled) {
        setUnlockMode('pin');
      } else if (lastUsed === 'password') {
        setUnlockMode('password');
      } else {
        setUnlockMode(baseScreen);
      }
      setIsInitializing(false);

      // Check API status to know if mobile-unlock is reachable (it needs the server).
      const statusResult = await checkStatus();
      const mobileAvailable = statusResult.online;

      await UnlockMethodCache.refresh(webApi).catch(err => logExpected('Refreshing the unlock methods failed', err));

      // Pick up unlock methods changed elsewhere, such as a passkey added in the web app; offline, the cached ones are used.
      if (PASSKEY_UNLOCK_SUPPORTED) {
        setPasskeyAvailable(await hasPasskeyUnlock());
      }

      // If the user last unlocked with mobile, auto-open the QR modal over the base screen.
      if (lastUsed === 'mobile' && mobileAvailable) {
        setShowMobileUnlockModal(true);
      }
    };

    initialize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount

  // Set header buttons on mount and clear on unmount
  useEffect((): (() => void) => {
    const headerButtonsJSX = !PopoutUtility.isPopup() ? (
      <HeaderButton
        onClick={() => PopoutUtility.openInNewPopup()}
        title={t('common.openInNewWindow')}
        iconType={HeaderIconType.EXPAND}
      />
    ) : null;

    setHeaderButtons(headerButtonsJSX);

    return () => {
      setHeaderButtons(null);
    };
  }, [setHeaderButtons, t]);

  /*
   * Cross-window unlock sync: reload when another window unlocks/logs in.
   */
  useEffect(() => {
    return vaultStateEvents.onVaultUnlocked(() => {
      if (!authInFlightRef.current) {
        window.location.reload();
      }
    });
  }, []);

  /**
   * Keep input focused for PIN mode
   */
  useEffect(() => {
    if (unlockMode !== 'pin') {
      return;
    }

    /**
     * Focus the hidden input element
     */
    const focusInput = (): void => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    };

    /**
     * Re-focus input whenever user clicks anywhere on the page
     */
    const handleClick = (): void => {
      focusInput();
    };

    /**
     * Re-focus input when window/extension regains focus
     */
    const handleFocus = (): void => {
      focusInput();
    };

    focusInput();

    const container = containerRef.current;
    if (container) {
      container.addEventListener('click', handleClick);
    }
    window.addEventListener('focus', handleFocus);

    return (): void => {
      if (container) {
        container.removeEventListener('click', handleClick);
      }
      window.removeEventListener('focus', handleFocus);
    };
  }, [unlockMode]);

  /**
   * Run a login or unlock flow in the background and show its outcome. Resolves to the outcome, or null when none ran.
   */
  const runBackgroundAuth = async (start: () => Promise<BackgroundAuthResult | null>): Promise<BackgroundAuthResult | null> => {
    authInFlightRef.current = true;
    let result: BackgroundAuthResult | null = null;
    try {
      result = await start();
      if (result) {
        await handleAuthResult(result);
      }
    } catch (err) {
      logFailure('Unlock error', err);
      setError(t('common.errors.unknownErrorTryAgain'));
    } finally {
      // After a success the page navigates away, keep ignoring the unlock event until then.
      authInFlightRef.current = result?.status === 'success';
    }
    return result;
  };

  /**
   * Show the outcome of a background login or unlock flow.
   */
  const handleAuthResult = async (result: BackgroundAuthResult): Promise<void> => {
    switch (result.status) {
      case 'success': {
        const finishError = await finishBackgroundAuth(result.offline);
        if (finishError) {
          setError(finishError);
        }
        return;
      }
      case 'wrongPassword':
        handlePasswordFailedAttempt(result.failedAttempts);
        return;
      case 'pinFailed':
        handlePinFailure(result.reason, result.attemptsRemaining);
        return;
      case 'logout':
        await app.logout(result.message ?? t(result.reasonKey ?? 'common.errors.unknownError'));
        return;
      case 'error':
        setError(formatErrorMessage(result.error, t));
        setPin('');
        return;
      default:
        // A login flow finished while this page was open, reinitialize routes to where it left the popup.
        navigate('/reinitialize', { replace: true });
    }
  };

  /**
   * Handle password unlock (supports both online and offline mode)
   */
  const handlePasswordSubmit = async (e: React.FormEvent) : Promise<void> => {
    e.preventDefault();
    setError(null);
    showLoading();
    await runBackgroundAuth(() => sendMessage('AUTH_UNLOCK_PASSWORD', { password }));
    hideLoading();
  };

  /**
   * Handle PIN input change
   */
  const handlePinChange = useCallback(async (newPin: string): Promise<void> => {
    setPin(newPin);
    setError(null);

    // Auto-submit when PIN length is reached
    if (newPin.length === pinLength) {
      // Small delay to allow UI to update with the last digit before showing loading spinner
      await new Promise(resolve => setTimeout(resolve, 50));
      await handlePinUnlock(newPin);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinLength]);

  /**
   * Handle numpad button click
   */
  const handleNumpadClick = (digit: string): void => {
    if (pin.length < pinLength) {
      handlePinChange(pin + digit);
    }
  };

  /**
   * Handle backspace
   */
  const handleBackspace = (): void => {
    setPin(pin.slice(0, -1));
    setError(null);
  };

  /**
   * Handle PIN unlock (supports both online and offline mode)
   */
  const handlePinUnlock = async (pinToUse: string = pin): Promise<void> => {
    if (pinToUse.length !== pinLength) {
      return;
    }

    setError(null);
    showLoading();
    await runBackgroundAuth(() => sendMessage('AUTH_UNLOCK_PIN', { pin: pinToUse }));
    hideLoading();
  };

  /**
   * Show a rejected PIN.
   */
  const handlePinFailure = (reason: 'locked' | 'invalidFormat' | 'incorrect', attemptsRemaining?: number): void => {
    if (reason === 'locked') {
      setPinAvailable(false);
      setUnlockMode('password');
      setError(t('settings.unlockMethod.pinLocked'));
      return;
    }

    if (reason === 'invalidFormat') {
      setError(t('settings.unlockMethod.invalidPinFormat'));
    } else if (attemptsRemaining === 1) {
      setError(t('settings.unlockMethod.incorrectPinSingular'));
    } else {
      setError(t('settings.unlockMethod.incorrectPin', { attemptsRemaining }));
    }
    setPin('');
  };

  /**
   * Handle failed password attempt with brute force protection
   */
  const handlePasswordFailedAttempt = (newAttempts: number): void => {
    const remainingAttempts = MAX_PASSWORD_ATTEMPTS - newAttempts;

    // Clear password field
    setPassword('');

    if (newAttempts >= MAX_PASSWORD_ATTEMPTS) {
      // Max attempts reached - logout user
      setError(t('auth.maxAttemptsReached'));
      // Delay to let user read the message
      setTimeout(async () => {
        await authContext.clearAuthUserInitiated();
      }, 2000);
    } else if (newAttempts >= PASSWORD_WARNING_THRESHOLD) {
      // Show warning about remaining attempts
      setError(t('auth.passwordAttemptsWarning', { remainingAttempts }));
    } else {
      // Show standard incorrect password error
      setError(t('common.errors.wrongPassword'));
    }
  };

  /**
   * Handle logout click - opens the logout confirmation modal.
   */
  const handleLogoutClick = () : void => {
    setShowLogoutConfirm(true);
  };

  /**
   * Handle logout (after confirmation).
   * Uses clearAuthUserInitiated to fully clear vault data since user explicitly chose to logout.
   */
  const handleLogout = async () : Promise<void> => {
    setShowLogoutConfirm(false);
    try {
      await webApi.revokeTokens();
      await authContext.clearAuthUserInitiated();
    } catch (error) {
      logFailure('Error during logout', error);
    }
  };

  /**
   * Open the vault after this window stored the Account Key: load the local vault, then sync on the reinitialize page.
   * Other windows pick up the stored key via vaultStateEvents.onVaultUnlocked and reload themselves.
   * @throws Error with an E-XXX code when the local vault does not decrypt.
   */
  const openUnlockedVault = async (): Promise<void> => {
    const sqliteClient = await dbContext.loadStoredDatabase();
    if (!sqliteClient) {
      // Edge case: no vault loaded but no error thrown (shouldn't happen)
      throw new Error(t('common.errors.unknownErrorTryAgain'));
    }

    if (await sqliteClient.requiresLegacySqliteBlobMigration()) {
      navigate('/upgrade', { replace: true });
      return;
    }

    await LocalPreferencesService.setVaultLockedDismissUntil(0);
    await LocalPreferencesService.setPasskeyLockedDismissUntil(0);
    await resetFailedAttempts();
    await LocalPreferencesService.resetPasswordUnlockFailedAttempts();
    navigate('/reinitialize', { replace: true });
  };

  /**
   * Unlock with a passkey added as unlock method in the web app: its PRF output opens the cached key chain here, the background
   * checks the server status and stores the Account Key.
   */
  const handlePasskeyUnlock = async (): Promise<void> => {
    setError(null);
    try {
      const accountKey = await unlockWithPasskey();
      showLoading();
      await runBackgroundAuth(() => sendMessage('AUTH_UNLOCK_PASSKEY', { accountKey }));
    } catch (err) {
      if (err instanceof WebAuthnNotSupportedError) {
        setError(t('auth.unlockPage.webAuthnNotSupportedError'));
      } else if (!isWebAuthnCancel(err)) {
        setError(formatErrorMessage(await describeAuthError(err), t));
        logFailure('Passkey unlock error', err);
      }
    } finally {
      hideLoading();
    }
  };

  /**
   * Handle successful mobile unlock
   */
  const handleMobileUnlockSuccess = async (result: MobileLoginResult): Promise<void> => {
    showLoading();
    try {
      // Check if the approval belongs to the same account as the current session.
      if (authContext.username && result.username.toLowerCase() !== authContext.username.toLowerCase()) {
        setError(t('apiErrors.USERNAME_MISMATCH'));
        return;
      }

      /*
       * Revoke the old refresh token (from existing logged in session) before setting new ones
       * that we get from the mobile login request.
       */
      await webApi.revokeCurrentTokens();

      // Set new auth tokens
      await authContext.setAuthTokens(result.username, result.token, result.refreshToken);

      // The mobile device sends its stored key, which opens the key chain; the unlock methods are cached with it.
      const accountKey = await VaultKeyService.resolveKeyChain({ accountKey: result.accountKey }, webApi, { salt: result.salt, encryptionType: result.encryptionType, encryptionSettings: result.encryptionSettings });
      await dbContext.storeAccountKey(accountKey);
      await LocalPreferencesService.setLastUsedUnlockMethod('mobile');
      await openUnlockedVault();
    } catch (err) {
      // Server refused this client version.
      if (err instanceof ClientUpgradeRequiredError) {
        await app.logout(t('common.errors.clientNotSupported'));
      } else if (err instanceof VaultVersionIncompatibleError) {
        // Check if it's a version incompatibility error
        await app.logout(err.message);
      } else {
        setError(formatErrorMessage(await describeAuthError(err), t));
      }
      logFailure('Mobile unlock error', err);
    } finally {
      hideLoading();
    }
  };

  /**
   * Switch to password mode
   */
  const switchToPassword = () : void => {
    setUnlockMode('password');
    setError(null);
  };

  /**
   * Switch to PIN mode
   */
  const switchToPin = () : void => {
    setUnlockMode('pin');
    setError(null);
  };

  // Generate PIN dots display
  const pinDots = Array.from({ length: pinLength }, (_, i) => (
    <div
      key={i}
      className={`w-4 h-4 rounded-full border-2 transition-all ${
        i < pin.length
          ? 'bg-primary-500 border-primary-500'
          : 'bg-transparent border-gray-300 dark:border-gray-600'
      }`}
    />
  ));

  /*
   * While the available unlock methods are still being resolved, show a loading
   * spinner instead of defaulting to the password screen. This prevents the
   * password UI from flashing before switching to PIN.
   */
  if (isInitializing) {
    return (
      <div className="flex flex-col items-center justify-center p-4 min-h-[200px]">
        <LoadingSpinner />
      </div>
    );
  }

  // Render PIN unlock UI
  if (unlockMode === 'pin') {
    return (
      <div ref={containerRef} className="flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md">
          {/* User Avatar and Username Section */}
          <UsernameAvatar />

          {/* Main Content Card */}
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
            {/* Title */}
            <div className="text-center mb-4">
              <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-1">
                {t('auth.unlockTitle')}
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {t('auth.enterPinToUnlock')}
              </p>
            </div>

            {/* PIN Dots Display */}
            <div className="flex flex-wrap justify-center gap-2 mb-4">
              {pinDots}
            </div>

            {/* Error Message */}
            {error && <AlertMessage type="error" message={error} className="mb-3 text-center" />}

            {/* Hidden Input for Keyboard Entry */}
            <input
              ref={inputRef}
              type="password"
              maxLength={pinLength}
              value={pin}
              onChange={(e) => handlePinChange(e.target.value)}
              className="w-0 h-0 opacity-0 absolute"
              autoFocus
              aria-label={t('auth.pinInput')}
            />

            {/* On-Screen Numpad */}
            <div>
              <div className="grid grid-cols-3 gap-2">
                {/* Numbers 1-9 */}
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleNumpadClick(num.toString())}
                    className="h-12 flex items-center justify-center text-xl font-semibold bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-white rounded-lg transition-colors active:scale-95"
                  >
                    {num}
                  </button>
                ))}

                {/* Empty space, 0, Backspace */}
                <div />
                <button
                  type="button"
                  onClick={() => handleNumpadClick('0')}
                  className="h-12 flex items-center justify-center text-xl font-semibold bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-white rounded-lg transition-colors active:scale-95"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  className="h-12 flex items-center justify-center bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-900 dark:text-white rounded-lg transition-colors active:scale-95"
                  aria-label={t('common.backspace')}
                >
                  <Icon name="backspace" className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Use Password Button */}
          <div className="text-center text-sm text-gray-500 dark:text-gray-400 mt-6">
            <button type="button" onClick={switchToPassword} className="text-primary-600 hover:text-primary-700 dark:text-primary-500 dark:hover:text-primary-400 hover:underline font-medium">{t('auth.useMasterPassword')}</button>
          </div>

          {passkeyAvailable && (
            <div className="text-center text-sm text-gray-500 dark:text-gray-400 mt-3">
              <button type="button" onClick={() => void handlePasskeyUnlock()} className="text-primary-600 hover:text-primary-700 dark:text-primary-500 dark:hover:text-primary-400 hover:underline font-medium">{t('auth.unlockPage.unlockWithWebAuthn')}</button>
            </div>
          )}
        </div>

        <MobileUnlockModal
          isOpen={showMobileUnlockModal}
          onClose={() => setShowMobileUnlockModal(false)}
          onSuccess={handleMobileUnlockSuccess}
          webApi={webApi}
          mode="unlock"
        />

        <LogoutConfirmModal
          isOpen={showLogoutConfirm}
          onClose={() => setShowLogoutConfirm(false)}
          onConfirm={handleLogout}
        />
      </div>
    );
  }

  // Render password unlock UI
  return (
    <div className="flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* User Avatar and Username Section */}
        <UsernameAvatar />

        {/* Main Content Card */}
        <form onSubmit={handlePasswordSubmit} className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
          {/* Title */}
          <div className="text-center mb-6">
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">
              {t('auth.unlockTitle')}
            </h1>
          </div>

          {/* Error Message */}
          {error && <AlertMessage type="error" message={error} className="mb-4" />}

          <div className="mb-4">
            <label className="block text-gray-700 dark:text-gray-200 font-medium mb-2" htmlFor="password">
              {t('auth.masterPassword')}
            </label>
            <div className="relative">
              <input
                className="shadow appearance-none border rounded-lg w-full py-2 px-3 pr-10 text-gray-700 dark:text-gray-200 dark:bg-gray-700 dark:border-gray-600 leading-tight focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('auth.passwordPlaceholder')}
                required
                autoFocus
              />
              <button
                type="button"
                className="absolute right-2 top-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                <HeaderIcon type={showPassword ? HeaderIconType.EYE_OFF : HeaderIconType.EYE} className="w-5 h-5 text-gray-400 dark:text-gray-500" />
              </button>
            </div>
          </div>

          <Button type="submit">
            {t('auth.unlockVault')}
          </Button>

          {/* Mobile Unlock Button (only shown when server is online as it requires the server) */}
          {!dbContext.isOffline && (
            <button
              type="button"
              onClick={() => setShowMobileUnlockModal(true)}
              className="w-full max-w-md mt-4 px-4 py-2 text-sm font-medium text-center text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 focus:ring-4 focus:ring-gray-200 dark:bg-gray-600 dark:text-white dark:border-gray-500 dark:hover:bg-gray-500 dark:focus:ring-gray-700 flex items-center justify-center gap-2"
            >
              <Icon name="device-mobile" className="w-5 h-5" />
              {t('auth.unlockWithMobile')}
            </button>
          )}

          {/* Passkey Unlock Button (works offline: the passkey opens the cached key chain) */}
          {passkeyAvailable && (
            <button
              type="button"
              onClick={handlePasskeyUnlock}
              className="w-full max-w-md mt-4 px-4 py-2 text-sm font-medium text-center text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 focus:ring-4 focus:ring-gray-200 dark:bg-gray-600 dark:text-white dark:border-gray-500 dark:hover:bg-gray-500 dark:focus:ring-gray-700 flex items-center justify-center gap-2"
            >
              <Icon name="user-key-lucide" className="w-5 h-5" />
              {t('auth.unlockPage.unlockWithWebAuthn')}
            </button>
          )}

          <div className="text-center text-sm text-gray-500 dark:text-gray-400 mt-6">
            {t('auth.switchAccounts')} <button type="button" onClick={handleLogoutClick} className="text-primary-600 hover:text-primary-700 dark:text-primary-500 dark:hover:text-primary-400 hover:underline font-medium">{t('common.logout')}</button>
          </div>
        </form>

        {pinAvailable && (
          <div className="text-center text-sm text-gray-500 dark:text-gray-400 mt-6">
            <button type="button" onClick={switchToPin} className="text-primary-600 hover:text-primary-700 dark:text-primary-500 dark:hover:text-primary-400 hover:underline font-medium">{t('auth.unlockWithPin')}</button>
          </div>
        )}
      </div>

      <MobileUnlockModal
        isOpen={showMobileUnlockModal}
        onClose={() => setShowMobileUnlockModal(false)}
        onSuccess={handleMobileUnlockSuccess}
        webApi={webApi}
        mode="unlock"
      />

      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={handleLogout}
      />
    </div>
  );
};

export default Unlock;
