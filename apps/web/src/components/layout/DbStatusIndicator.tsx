import { getPlatform } from '@aliasvault/client/platform';
import { hasUnsyncedUserChanges } from '@aliasvault/client/sync/VaultDirtyState';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import SmallLoadingIndicator from '@/components/loading/SmallLoadingIndicator';
import Icon from '@/components/shared/Icon';
import { useDb } from '@/context/DbContext';
import { useNotifications } from '@/context/NotificationContext';
import { useVaultSync } from '@/hooks/useVaultSync';
import { StorageKeys } from '@/utils/StorageKeys';
import { vaultStore } from '@/vault/VaultStore';

/** How long the indicator keeps spinning after a sync started, so a fast sync is still visible. */
const MIN_SPIN_MS = 600;

/** Spinner colors per sync direction: green pulls, primary pushes. */
const PULL_FILL = 'fill-green-500';
const PUSH_FILL = 'fill-primary-600';

/**
 * Vault sync indicator in the top bar. Only visible when doing something: spins while syncing, and shows a 
 * retry button with a red dot once a sync failed while the vault holds changes of the user the server does not have yet.
 */
const DbStatusIndicator: React.FC = () => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const { syncVault } = useVaultSync();
  const notifications = useNotifications();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [holdSpinning, setHoldSpinning] = useState(false);
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false);
  const [lastSyncFailed, setLastSyncFailed] = useState(false);
  const [spinFill, setSpinFill] = useState(PULL_FILL);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isBusy = dbContext.isSyncing || dbContext.isUploading || isRefreshing;

  // Keep the color of the last phase, so the spinner does not change color while it is held after a push.
  useEffect(() => {
    if (dbContext.isUploading) {
      setSpinFill(PUSH_FILL);
    } else if (dbContext.isSyncing) {
      setSpinFill(PULL_FILL);
    }
  }, [dbContext.isSyncing, dbContext.isUploading]);

  useEffect(() => {
    if (isBusy) {
      setHoldSpinning(true);
      if (holdTimer.current) {
        clearTimeout(holdTimer.current);
      }
      holdTimer.current = setTimeout(() => setHoldSpinning(false), MIN_SPIN_MS);
    }
  }, [isBusy]);

  useEffect(() => {
    return (): void => {
      if (holdTimer.current) {
        clearTimeout(holdTimer.current);
      }
    };
  }, []);

  const isSpinning = isBusy || holdSpinning;

  useEffect(() => vaultStore.onSyncFailureChange(setLastSyncFailed), []);

  // Re-check the pending changes whenever a sync finishes or the dirty flag changes.
  useEffect(() => {
    if (isBusy) {
      return undefined;
    }
    let cancelled = false;
    /**
     * Read whether the vault holds unsynced changes of the user.
     */
    const check = (): void => {
      void hasUnsyncedUserChanges().then(value => {
        if (!cancelled) {
          setHasUnsyncedChanges(value);
        }
      });
    };
    check();
    const unwatch = getPlatform().storage.watch(StorageKeys.IS_DIRTY, check);
    return (): void => {
      cancelled = true;
      unwatch();
    };
  }, [isBusy]);

  // Only a sync that failed makes pending changes an error; before the first attempt they are simply on their way.
  const showSyncError = lastSyncFailed && hasUnsyncedChanges;

  /**
   * Sync with the server. When the user's changes still did not get through, say so again.
   */
  const onRefreshClick = useCallback(async (): Promise<void> => {
    setIsRefreshing(true);
    let wasOffline = false;
    let errorMessage: string | null = null;
    try {
      await syncVault({
        /**
         * The server was not reachable.
         */
        onOffline: (): void => {
          wasOffline = true;
        },
        /**
         * The sync failed, or threw.
         */
        onError: (message: string): void => {
          errorMessage = message;
        },
      });
      if (wasOffline) {
        notifications.addErrorMessage(t('common.errors.serverNotAvailable'), true);
      } else if (errorMessage !== null) {
        // A sync error with details already shows in the sync error dialog; anything else (e.g. an exception) shows here.
        if (await getPlatform().storage.get(StorageKeys.LAST_SYNC_ERROR) === null) {
          notifications.addErrorMessage(errorMessage, true);
        }
      } else if (await hasUnsyncedUserChanges()) {
        notifications.addErrorMessage(t('common.vaultSaveError'), true);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [notifications, syncVault, t]);

  /**
   * The tooltip for the current state.
   */
  const getStatusTitle = (): string => {
    if (dbContext.isUploading) {
      return t('common.syncingChanges');
    }
    if (dbContext.isSyncing) {
      return t('common.loadingVault');
    }
    if (showSyncError) {
      return t('common.vaultSaveError');
    }
    return t('common.syncVaultData');
  };

  if (!isSpinning && !showSyncError) {
    return null;
  }

  return (
    <div className="ms-1 items-center flex" id="vault-sync-indicator" data-syncing={isSpinning ? 'true' : 'false'}>
      <SmallLoadingIndicator title={getStatusTitle()} spinning={isSpinning} fillClass={spinFill}>
        {!isSpinning && (
          <button className="absolute p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-2xl" id="vault-refresh-btn" onClick={onRefreshClick}>
            <Icon name="refresh" className="h-4 w-4 text-gray-400" />
            {showSyncError && <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500" aria-hidden="true"></span>}
          </button>
        )}
      </SmallLoadingIndicator>
    </div>
  );
};

export default DbStatusIndicator;
