import React, { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import LoadingSpinner from '@/entrypoints/popup/components/LoadingSpinner';
import { useApp } from '@/entrypoints/popup/context/AppContext';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useNavigation } from '@/entrypoints/popup/context/NavigationContext';
import useCurrentTabInfo from '@/entrypoints/popup/hooks/useCurrentTabInfo';
import { consumePendingRedirectUrl } from '@/entrypoints/popup/hooks/useVaultLockRedirect';
import { useVaultSync } from '@/entrypoints/popup/hooks/useVaultSync';

import { logFailure } from '@/utils/Diagnostics';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';
import { NavigationStateService } from '@/utils/NavigationStateService';

const PAGE_MEMORY_DURATION = 120 * 1000; // 2 minutes in milliseconds

/**
 * Initialize component that handles initial application setup, authentication checks,
 * vault synchronization, and state restoration.
 */
const Reinitialize: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { setIsInitialLoading } = useLoading();
  const { syncVault } = useVaultSync();
  const { getCurrentTabInfo } = useCurrentTabInfo();
  const { seedNavigationStack } = useNavigation();
  const hasInitialized = useRef(false);

  // Auth and DB state
  const { isInitialized: authInitialized, isLoggedIn } = useApp();
  const { dbInitialized, dbAvailable, refreshSyncState, requiresLegacySqliteBlobMigration, requiresManifestMigration } = useDb();

  // Derived state
  const isFullyInitialized = authInitialized && dbInitialized;
  const requiresAuth = isFullyInitialized && (!isLoggedIn || !dbAvailable);

  /**
   * Navigate to the items index when the popup opens with a fresh (non-restored) state.
   */
  const navigateToIndex = useCallback((): void => {
    navigate('/items', { replace: true });
  }, [navigate]);

  /**
   * Restore the last visited page and navigation history if it was visited within the memory duration.
   * Compares with the current tab URL: if user navigated away from matched page, restore their navigation.
   */
  const restoreLastPage = useCallback(async (): Promise<void> => {
    /*
     * Read the current tab so we can detect tab changes (used to decide between
     * restoring the last page vs. showing a fresh index).
     */
    const tabInfo = await getCurrentTabInfo();

    const [{ lastPage, lastVisitTime, history: savedHistory }, lastTabUrl] = await Promise.all([
      NavigationStateService.getNavigationState(),
      NavigationStateService.getLastTabUrl(),
    ]);

    // Check if user switched to a different tab (different URL)
    const currentTabUrl = tabInfo?.currentUrl;
    const hasTabChanged = currentTabUrl && lastTabUrl && currentTabUrl !== lastTabUrl;

    if (lastPage && lastVisitTime) {
      const timeSinceLastVisit = Date.now() - lastVisitTime;
      if (timeSinceLastVisit <= PAGE_MEMORY_DURATION) {
        /*
         * Show a fresh items index if:
         * - Tab URL has changed (user switched tabs), or
         * - lastPage is the default index (/items, no search query) - the "home" state.
         *
         * Otherwise restore the user's navigation, since they had navigated to a
         * specific page (settings, add/edit forms, a particular item, folder view,
         * search queries, etc.) that we want to bring them back to.
         */
        const lastHistoryEntry = savedHistory?.[savedHistory.length - 1];
        const hasSearchQuery = lastHistoryEntry?.search && lastHistoryEntry.search.length > 0;
        const isOnDefaultIndexPage = lastPage === '/items' && !hasSearchQuery;
        const shouldUseFreshMatch = hasTabChanged || isOnDefaultIndexPage;

        if (!shouldUseFreshMatch) {
          /*
           * Restore the user's navigation since they navigated away from the auto-matched page. The full
           * stack is replayed, not just its first and last page, so the back button walks the same trail
           * the user took (e.g. items > folder > item) instead of dropping them back on the index.
           */
          const entries = savedHistory && savedHistory.length > 0 && lastHistoryEntry?.pathname === lastPage
            ? savedHistory
            : [{ pathname: lastPage, search: lastHistoryEntry?.search ?? '', hash: '' }];

          seedNavigationStack(entries);
          entries.forEach((entry, index) => {
            navigate(entry.pathname + (entry.search || ''), { replace: index === 0 });
          });
          return;
        }
      }
    }

    // Clear stored navigation data since we're using fresh URL matching
    await Promise.all([
      NavigationStateService.clearNavigationState(),
      sendMessage('POPUP_CLEAR_PERSISTED_FORM_VALUES'),
    ]);

    // Save current tab URL for future tab-switch detection
    if (currentTabUrl) {
      await NavigationStateService.setLastTabUrl(currentTabUrl);
    }

    // Navigate to the items index: any current-site match is shown as a suggestion there.
    navigateToIndex();
  }, [navigate, getCurrentTabInfo, navigateToIndex, seedNavigationStack]);

  /**
   * Run sync in background. If server has newer vault, useVaultSync will:
   * 1. Download and merge (if needed)
   * 2. Call dbContext.loadStoredDatabase() which updates sqliteClient
   * 3. ItemsList reacts to sqliteClient changes and auto-refreshes
   *
   * Note: onSuccess triggers refreshSyncState to ensure any UI components
   * watching sync state will re-render with the updated vault data.
   */
  const runBackgroundSync = useCallback((): void => {
    if (hasInitialized.current) {
      return;
    }
    hasInitialized.current = true;

    syncVault({
      /**
       * Handle successful sync - refresh sync state to trigger UI updates.
       * @param _hasNewVault Whether a new vault was downloaded
       */
      onSuccess: async (_hasNewVault) => {
        await refreshSyncState();
      },
      /**
       * Handle sqlite-blob legacy upgrade.
       */
      onLegacySqliteBlobUpgradeRequired: () => {
        navigate('/upgrade', { replace: true });
      },
      /**
       * Handle the manifest migration, which the same gate serves.
       */
      onManifestMigrationRequired: () => {
        navigate('/upgrade', { replace: true });
      },
      /**
       * Handle sync errors silently - user already has local vault.
       * @param error Error message
       */
      onError: (error) => {
        logFailure('Background vault sync error', error);
      }
    });
  }, [syncVault, refreshSyncState, navigate]);

  /**
   * Note: by depending on `location.key`, this effect re-runs navigation logic if `/reinitialize` is visited again
   * without remounting (e.g. after unlock or login). This prevents the user from getting stuck on a blank page.
   */
  useEffect(() => {
    /**
     * Handle initialization and redirect logic
     */
    const handleInitialization = async (): Promise<void> => {
      // Check for inline unlock mode
      const urlParams = new URLSearchParams(window.location.search);
      const inlineUnlock = urlParams.get('mode') === 'inline_unlock';

      if (!isFullyInitialized) {
        return;
      }

      if (requiresAuth) {
        setIsInitialLoading(false);

        // Determine which auth page to show
        if (!isLoggedIn) {
          navigate('/login', { replace: true });
        } else if (!dbAvailable) {
          navigate('/unlock', { replace: true });
        }
        return;
      }

      // Check if the vault requires a migration. If so, navigate to the upgrade page.
      if (await requiresLegacySqliteBlobMigration() || await requiresManifestMigration()) {
        navigate('/upgrade', { replace: true });
        return;
      }

      /**
       * Navigate immediately using local vault without waiting for sync. 
       * This ensures the UI is responsive even if server is slow to respond.
       * All branches below are idempotent so this can safely run more than once (see the `location.key` note above).
       */
      if (inlineUnlock) {
        if (!hasInitialized.current) {
          hasInitialized.current = true;
          await sendMessage('VAULT_START_SYNC');
        }
        window.close();
        return;
      }

      setIsInitialLoading(false);

      // Check for pending redirect URL in storage (set by the passkey popup before unlock or login)
      const pendingRedirectUrl = await consumePendingRedirectUrl();
      if (pendingRedirectUrl) {
        navigate(pendingRedirectUrl, { replace: true });
      } else {
        await restoreLastPage();
      }

      // Run the background sync once.
      runBackgroundSync();
    };

    handleInitialization();
  }, [isFullyInitialized, requiresAuth, isLoggedIn, dbAvailable, location.key, navigate, setIsInitialLoading, restoreLastPage, requiresLegacySqliteBlobMigration, requiresManifestMigration, runBackgroundSync]);

  return (
    <div className="flex justify-center items-center p-8">
      <LoadingSpinner />
    </div>
  );
};

export default Reinitialize;
