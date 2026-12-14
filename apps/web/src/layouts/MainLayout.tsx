import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';

import GlobalNotificationDisplay from '@/components/alerts/GlobalNotificationDisplay';
import ClipboardCountdownBar from '@/components/layout/ClipboardCountdownBar';
import Footer from '@/components/layout/Footer';
import TopMenu from '@/components/layout/TopMenu';
import ConfirmModal from '@/components/shared/ConfirmModal';
import { AccountReminderProvider } from '@/context/AccountReminderContext';
import { useAuth } from '@/context/AuthContext';
import { useDb } from '@/context/DbContext';
import { QuickCreateProvider } from '@/context/QuickCreateContext';
import { useAutoLock } from '@/hooks/useAutoLock';
import { useVaultLanguage } from '@/hooks/useVaultLanguage';
import { useVaultSync } from '@/hooks/useVaultSync';
import { setLocalPreference } from '@/utils/LocalPreferences';
import { LocalPreferenceKeys } from '@/utils/StorageKeys';
import { vaultStore } from '@/vault/VaultStore';

/**
 * Layout of the logged-in area: not logged in goes to the start page, a locked vault to the unlock page,
 * and a vault that is not loaded yet to the sync page which returns here.
 */
const MainLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isInitialized, isLoggedIn, globalMessage } = useAuth();
  const { t } = useTranslation();
  const { dbInitialized, dbAvailable, syncError, clearSyncError } = useDb();
  const { syncVault } = useVaultSync();
  const [gatePassed, setGatePassed] = useState(false);
  const isReady = gatePassed || (isInitialized && isLoggedIn && dbInitialized && dbAvailable);
  const hasSynced = useRef(false);
  useVaultLanguage(isReady);
  useAutoLock(isReady);

  useEffect(() => {
    if (!isInitialized || !dbInitialized) {
      return;
    }

    /**
     * Decide where the user has to go before the page can render.
     */
    const gate = async (): Promise<void> => {
      const status = await vaultStore.checkAuthStatus();
      if (!status.isLoggedIn || !isLoggedIn) {
        // A forced logout (session expired, revoked) leaves a message for the login page to show.
        navigate(globalMessage ? '/user/login' : '/user/start', { replace: true });
        return;
      }
      // Unlock continues via the sync page, which returns to this URL.
      if (status.isVaultLocked || !dbAvailable) {
        setLocalPreference(LocalPreferenceKeys.RETURN_URL, location.pathname + location.search);
        navigate(status.isVaultLocked ? '/unlock' : '/sync', { replace: true });
        return;
      }
      setGatePassed(true);
    };
    void gate();
  }, [isInitialized, isLoggedIn, globalMessage, dbInitialized, dbAvailable, navigate, location.pathname, location.search]);

  /**
   * Once the vault is open, check the server for a newer vault in the background (once per page load).
   */
  useEffect(() => {
    if (!isReady || hasSynced.current) {
      return;
    }
    hasSynced.current = true;
    void syncVault({
      /**
       * A pending migration sends the user through the sync page.
       */
      onLegacySqliteBlobUpgradeRequired: () => navigate('/sync', { replace: true }),
      /**
       * A pending migration sends the user through the sync page.
       */
      onManifestMigrationRequired: () => navigate('/sync', { replace: true }),
      /**
       * A failed background sync is not fatal; the local vault stays usable and the sync error dialog shows why.
       */
      onError: (error) => console.error('Background vault sync error:', error),
    });
  }, [isReady, syncVault, navigate]);

  if (!isReady) {
    return null;
  }

  return (
    <AccountReminderProvider>
      <QuickCreateProvider>
        <ClipboardCountdownBar />
        <TopMenu />
        <div className="flex pt-16 mb-4 lg:mb-16 overflow-x-hidden bg-gray-100 dark:bg-gray-900 relative">
          <div id="main-content" className="relative w-full max-w-screen-2xl mx-auto h-full overflow-y-auto bg-gray-100 dark:bg-gray-900 min-h-[300px]">
            <main>
              <GlobalNotificationDisplay />
              <Outlet />
            </main>
          </div>
        </div>
        <Footer />
        {syncError && (
          <ConfirmModal title={t('common.error')} message={syncError} confirmText={t('common.close')} onClose={() => void clearSyncError()} />
        )}
      </QuickCreateProvider>
    </AccountReminderProvider>
  );
};

export default MainLayout;
