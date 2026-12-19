import { syncErrorMessage } from '@aliasvault/client/sync/SyncErrorMessage';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { useApp } from '@/entrypoints/popup/context/AppContext';
import { useDb } from '@/entrypoints/popup/context/DbContext';

import { logFailure } from '@/utils/Diagnostics';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

/**
 * Minimum time (ms) an in-flight indicator stays visible once it has appeared.
 * A sync that resolves in tens of milliseconds would otherwise flicker the badge, so we hold it just long enough
 * to register as a state rather than a flicker. This also bridges the short idle gap between two chained syncs,
 * which would otherwise flicker the badge off and straight back on.
 */
const MIN_SYNC_DISPLAY_TIME = 400;

/**
 * Grace period (ms) before the pending indicator appears. A save flips the vault to dirty for a few hundred ms
 * even when the background sync will resolve it afterwards. So we wait a bit before showing the pending indicator
 * to avoid flashing the badge unnecessarily.
 */
const PENDING_DISPLAY_DELAY = 1000;

/** Spinner colors per sync direction. */
const PULL_FILL = 'fill-green-500';
const PUSH_FILL = 'fill-primary-600';

/** Same box as the header's other icon buttons, so the indicator lines up with them. */
const INDICATOR_BOX = 'w-8 h-8 mr-2 inline-flex items-center justify-center';

/**
 * The circular sync spinner.
 */
const SyncSpinner: React.FC<{ fillClass: string }> = ({ fillClass }) => (
  <Icon name="spinner-flowbite" className={`w-6 h-6 text-gray-100 dark:text-gray-700 animate-spin ${fillClass}`} />
);

/**
 * Keep the syncing indicator visible for a minimum amount of time, measured from the moment it first turned on to prevent flickering.
 * @param active - the underlying state the indicator reflects
 * @param minVisibleMs - how long the indicator has to stay visible at minimum
 * @returns Whether the indicator should be rendered.
 */
const useMinimumVisible = (active: boolean, minVisibleMs: number): boolean => {
  const [visible, setVisible] = useState(active);
  const shownAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (active) {
      if (shownAtRef.current === null) {
        shownAtRef.current = Date.now();
      }
      setVisible(true);
      return;
    }

    // Never shown, so there is nothing to hold on to.
    if (shownAtRef.current === null) {
      return;
    }

    const remaining = minVisibleMs - (Date.now() - shownAtRef.current);
    if (remaining <= 0) {
      shownAtRef.current = null;
      setVisible(false);
      return;
    }

    const timer = setTimeout((): void => {
      shownAtRef.current = null;
      setVisible(false);
    }, remaining);
    return (): void => clearTimeout(timer);
  }, [active, minVisibleMs]);

  return visible;
};

/**
 * Sync status indicator component.
 * Shows an offline badge, the web app's circular spinner while syncing, or an upload icon while changes are pending.
 *
 * Priority order (highest to lowest):
 * 1. Offline (gray) - network unavailable, clickable to retry
 * 2. Syncing (green spinner) - downloading new vault (minimum display time)
 * 3. Uploading (primary spinner) - uploading local changes to server (minimum display time)
 * 4. Pending (gray upload icon, primary dot) - local changes waiting to be uploaded, clickable to retry
 * 5. Hidden - when synced
 *
 * Note: The syncing indicator only appears when actually downloading a new vault,
 * not during routine checks where nothing changed.
 */
const ServerSyncIndicator: React.FC = () => {
  const { t } = useTranslation();
  const app = useApp();
  const dbContext = useDb();
  const [isRetrying, setIsRetrying] = useState(false);

  // Hold both in-flight indicators up long enough that a fast sync never flashes them
  const showSyncing = useMinimumVisible(dbContext.isSyncing, MIN_SYNC_DISPLAY_TIME);
  const showUploading = useMinimumVisible(dbContext.isUploading, MIN_SYNC_DISPLAY_TIME);

  // Track pending state with a grace delay so transient dirty windows never flash the badge
  const [showPending, setShowPending] = useState(false);

  /**
   * Only surface the pending indicator when the vault has stayed dirty for the grace period.
   */
  useEffect(() => {
    if (!dbContext.hasUnsyncedUserChanges) {
      setShowPending(false);
      return;
    }
    const timer = setTimeout((): void => setShowPending(true), PENDING_DISPLAY_DELAY);
    return (): void => clearTimeout(timer);
  }, [dbContext.hasUnsyncedUserChanges]);

  /**
   * Handle tap to force sync retry.
   */
  const handleRetry = useCallback(async (): Promise<void> => {
    if (isRetrying) {
      return;
    }

    setIsRetrying(true);

    try {
      const result = await sendMessage('VAULT_FULL_SYNC', {});

      // Handle logout requirement
      if (result.requiresLogout) {
        await app.logout(syncErrorMessage(result, t));
        return;
      }

      // Update offline state based on result
      if (result.wasOffline) {
        await dbContext.setIsOffline(true);
      } else if (dbContext.isOffline) {
        // We were offline but now succeeded
        await dbContext.setIsOffline(false);
      }

      // Reload database if we got a new vault
      if (result.hasNewVault) {
        await dbContext.loadStoredDatabase();
      }

      await dbContext.refreshSyncState();
    } catch (error) {
      logFailure('Retry sync error', error);
    } finally {
      setIsRetrying(false);
    }
  }, [isRetrying, dbContext, app, t]);

  /*
   * Only show when logged in AND vault is unlocked (dbAvailable).
   * When vault is locked, we can't sync anyway, so showing indicator is misleading.
   */
  if (!app.isLoggedIn || !dbContext.dbAvailable) {
    return null;
  }

  // Priority 1: Offline indicator (clickable to retry) - keep text for important context
  if (dbContext.isOffline) {
    return (
      <button
        onClick={handleRetry}
        disabled={isRetrying}
        className="flex items-center gap-1.5 mx-2 px-2 py-1 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 rounded-md text-xs font-medium cursor-pointer hover:opacity-80 active:opacity-60 transition-colors"
        title={t('sync.tapToRetry')}
        data-testid="sync-indicator-offline"
      >
        <div className="relative">
          {isRetrying ? (
            <Icon name="refresh" className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <>
              <Icon name="status-offline" className="w-3.5 h-3.5" />
              {dbContext.hasUnsyncedUserChanges && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-red-500 rounded-full" />
              )}
            </>
          )}
        </div>
        <span>{t('sync.offline')}</span>
      </button>
    );
  }

  /*
   * Priority 2 and 3: in-flight indicator (not clickable), a spinning ring colored by direction.
   * Syncing only shows when actually downloading a new vault; both are held for a minimum display time.
   */
  if (showSyncing || showUploading) {
    return (
      <div
        role="status"
        className={INDICATOR_BOX}
        title={showSyncing ? t('vault.syncingVault') : t('common.syncingChanges')}
        data-testid={showSyncing ? 'sync-indicator-syncing' : 'sync-indicator-uploading'}
      >
        <SyncSpinner fillClass={showSyncing ? PULL_FILL : PUSH_FILL} />
      </div>
    );
  }

  // Priority 4: Pending indicator (clickable to force sync), styled like the header's icon buttons
  if (showPending) {
    return (
      <button
        onClick={handleRetry}
        disabled={isRetrying}
        className={`${INDICATOR_BOX} rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-200 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-700 transition-colors`}
        title={t('sync.tapToRetry')}
        data-testid="sync-indicator-pending"
      >
        {isRetrying ? (
          <SyncSpinner fillClass={PUSH_FILL} />
        ) : (
          <div className="relative">
            <Icon name="cloud-upload" className="w-5 h-5" />
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-primary-500 dark:bg-primary-400 rounded-full animate-pulse" />
          </div>
        )}
      </button>
    );
  }

  return null;
};

export default ServerSyncIndicator;
