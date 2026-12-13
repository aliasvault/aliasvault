import { scopedKey } from '@aliasvault/client/database/ItemRef';
import { TRASH_RETENTION_DEFAULT_DAYS } from '@aliasvault/models/vault';
import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import ItemFilterDropdown from '@/entrypoints/popup/components/Items/ItemFilterDropdown';
import ItemIcon from '@/entrypoints/popup/components/Items/ItemIcon';
import LoadingSpinner from '@/entrypoints/popup/components/LoadingSpinner';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useHeaderButtons } from '@/entrypoints/popup/context/HeaderButtonsContext';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { ItemFilterType } from '@aliasvault/client/items/ItemFilters';
import type { Item } from '@aliasvault/models/vault';

/**
 * Calculate days remaining until permanent deletion.
 * @param deletedAt - ISO timestamp when item was deleted
 * @param retentionDays - Number of days to retain (defaults to TRASH_RETENTION_DEFAULT_DAYS)
 * @returns Number of days remaining, or 0 if already expired
 */
const getDaysRemaining = (deletedAt: string, retentionDays: number = TRASH_RETENTION_DEFAULT_DAYS): number => {
  const deletedDate = new Date(deletedAt);
  const expiryDate = new Date(deletedDate.getTime() + retentionDays * 24 * 60 * 60 * 1000);
  const now = new Date();
  const daysRemaining = Math.ceil((expiryDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(0, daysRemaining);
};

/**
 * Recently Deleted page - shows items in trash that can be restored or permanently deleted.
 */
const RecentlyDeleted: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dbContext = useDb();
  const { executeVaultMutationAsync } = useVaultMutate();
  const { setHeaderButtons } = useHeaderButtons();
  const [items, setItems] = useState<Item[]>([]);
  const [selectedItem, setSelectedItem] = useState<ItemRef | null>(null);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showConfirmEmptyAll, setShowConfirmEmptyAll] = useState(false);

  /**
   * Loading state with minimum duration for more fluid UX.
   */
  const [isLoading, setIsLoading] = useMinDurationLoading(true, 100);

  /**
   * Load recently deleted items.
   */
  const loadItems = useCallback(() => {
    if (dbContext?.sqliteClient) {
      const results = dbContext.sqliteClient.items.getRecentlyDeleted();
      setItems(results);
    }
  }, [dbContext?.sqliteClient]);

  /**
   * Restore an item from Recently Deleted.
   */
  const handleRestore = useCallback(async (item: ItemRef) => {
    if (!dbContext?.sqliteClient) {
      return;
    }

    await executeVaultMutationAsync(async () => {
      await dbContext.sqliteClient!.items.restore(item);
    });

    loadItems();
  }, [dbContext?.sqliteClient, executeVaultMutationAsync, loadItems]);

  /**
   * Permanently delete an item.
   */
  const handlePermanentDelete = useCallback(async () => {
    if (!dbContext?.sqliteClient || !selectedItem) {
      return;
    }

    await executeVaultMutationAsync(async () => {
      await dbContext.sqliteClient!.items.permanentlyDelete(selectedItem);
    });

    loadItems();
    setShowConfirmDelete(false);
    setSelectedItem(null);
  }, [dbContext?.sqliteClient, executeVaultMutationAsync, loadItems, selectedItem]);

  /**
   * Empty all items from Recently Deleted (permanent delete all).
   */
  const handleEmptyAll = useCallback(async () => {
    if (!dbContext?.sqliteClient) {
      return;
    }

    await executeVaultMutationAsync(async () => {
      for (const item of items) {
        await dbContext.sqliteClient!.items.permanentlyDelete(item);
      }
    });

    loadItems();
    setShowConfirmEmptyAll(false);
  }, [dbContext?.sqliteClient, executeVaultMutationAsync, items, loadItems]);

  // Clear header buttons on mount
  useEffect((): (() => void) => {
    setHeaderButtons(null);
    return () => setHeaderButtons(null);
  }, [setHeaderButtons]);

  // Load items on mount and when sqlite client changes
  useEffect(() => {
    /**
     * Load items from database.
     */
    const load = async (): Promise<void> => {
      if (dbContext?.sqliteClient) {
        setIsLoading(true);
        loadItems();
        setIsLoading(false);
      }
    };

    load();
  }, [dbContext?.sqliteClient, setIsLoading, loadItems]);

  /**
   * Handle closing the delete confirmation modal.
   */
  const handleCloseDeleteModal = useCallback(() => {
    setShowConfirmDelete(false);
    setSelectedItem(null);
  }, []);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center p-8">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <ItemFilterDropdown
          title={t('items.recentlyDeleted.title')}
          count={items.length}
          activeFilter="deleted"
          recentlyDeletedCount={items.length}
          onSelectFilter={(filter: ItemFilterType) => {
            navigate(`/items?filter=${encodeURIComponent(filter)}`);
          }}
          onSelectRecentlyDeleted={() => {/* already on this page */}}
        />
        {items.length > 0 && (
          <button
            onClick={() => setShowConfirmEmptyAll(true)}
            className="text-sm text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300"
          >
            {t('items.recentlyDeleted.emptyAll')}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="text-gray-500 dark:text-gray-400 space-y-2 mb-10">
          <p>{t('items.recentlyDeleted.noItems')}</p>
          <p className="text-sm">{t('items.recentlyDeleted.noItemsDescription', { days: TRASH_RETENTION_DEFAULT_DAYS })}</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            {t('items.recentlyDeleted.description', { days: TRASH_RETENTION_DEFAULT_DAYS })}
          </p>

          <ul className="mb-4 overflow-hidden bg-white border border-gray-200 rounded-lg shadow-sm divide-y divide-gray-200 dark:bg-gray-800 dark:border-gray-700 dark:divide-gray-700">
            {items.map(item => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const deletedAt = (item as any).DeletedAt;
              const daysRemaining = deletedAt ? getDaysRemaining(deletedAt) : TRASH_RETENTION_DEFAULT_DAYS;

              return (
                <li key={scopedKey(item.ManifestId, item.Id)} className="flex items-center gap-2 px-3 py-2.5">
                  <ItemIcon item={item} className="w-8 h-8 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-gray-900 dark:text-white truncate">{item.Name || t('items.untitled')}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {daysRemaining > 0 ? t('items.recentlyDeleted.daysRemaining', { count: daysRemaining }) : <span className="text-amber-600 dark:text-amber-400">{t('items.recentlyDeleted.expiringSoon')}</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button onClick={() => handleRestore(item)} className="px-2.5 py-1 text-sm font-medium rounded-md text-gray-700 bg-white ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:text-gray-200 dark:bg-gray-800 dark:ring-gray-600 dark:hover:bg-gray-700">
                      {t('items.recentlyDeleted.restore')}
                    </button>
                    <button onClick={() => {
                      setSelectedItem({ Id: item.Id, ManifestId: item.ManifestId });
                      setShowConfirmDelete(true);
                    }} className="px-2.5 py-1 text-sm font-medium rounded-md text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30">
                      {t('common.delete')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmDeleteModal
        isOpen={showConfirmDelete && !!selectedItem}
        onClose={handleCloseDeleteModal}
        onConfirm={handlePermanentDelete}
        title={t('items.recentlyDeleted.confirmDeleteTitle')}
        message={t('items.recentlyDeleted.confirmDeleteMessage')}
        confirmText={t('items.recentlyDeleted.deletePermanently')}
      />

      {/* Confirm Empty All Modal */}
      <ConfirmDeleteModal
        isOpen={showConfirmEmptyAll}
        onClose={() => setShowConfirmEmptyAll(false)}
        onConfirm={handleEmptyAll}
        title={t('items.recentlyDeleted.confirmEmptyAllTitle')}
        message={t('items.recentlyDeleted.confirmEmptyAllMessage', { count: items.length })}
        confirmText={t('items.recentlyDeleted.emptyAll')}
      />
    </div>
  );
};

export default RecentlyDeleted;
