import { scopedKey, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { TRASH_RETENTION_DEFAULT_DAYS } from '@aliasvault/models/vault';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Stack, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { toast } from 'sonner-native';

import type { DisplayItem } from '@/utils/DisplayItem';
import emitter from '@/utils/EventEmitter';

import { useHeaderInset } from '@/hooks/layout/useHeaderInset';
import { useColors } from '@/hooks/useColorScheme';
import { useVaultMutate } from '@/hooks/useVaultMutate';

import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ItemIcon } from '@/components/items/ItemIcon';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import { useDb } from '@/context/DbContext';

import type { ItemWithDeletedAt } from '@aliasvault/client/database/mappers/ItemMapper';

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
export default function RecentlyDeletedScreen(): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const navigation = useNavigation();
  const headerInset = useHeaderInset();
  const dbContext = useDb();
  const { executeVaultMutation } = useVaultMutate();

  const [items, setItems] = useState<DisplayItem<ItemWithDeletedAt>[]>([]);
  const [isLoadingItems, setIsLoadingItems] = useState(true);
  const [selectedItem, setSelectedItem] = useState<ItemRef | null>(null);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showConfirmEmptyAll, setShowConfirmEmptyAll] = useState(false);

  /**
   * Load recently deleted items.
   */
  const loadItems = useCallback(async (): Promise<void> => {
    if (!dbContext.sqliteClient) {
      return;
    }

    try {
      const results = await dbContext.sqliteClient.items.getRecentlyDeleted();
      setItems(results);
    } catch (err) {
      console.error('Error loading deleted items:', err);
      toast.error(t('items.errorLoadingItems'), { description: t('common.errors.unknownError') });
    } finally {
      setIsLoadingItems(false);
    }
  }, [dbContext.sqliteClient, t]);

  // Load items when screen is focused
  useFocusEffect(
    useCallback(() => {
      setIsLoadingItems(true);
      loadItems();
    }, [loadItems])
  );

  /**
   * Restore an item from Recently Deleted.
   */
  const handleRestore = useCallback(async (item: ItemRef): Promise<void> => {
    if (!dbContext.sqliteClient) {
      return;
    }

    await executeVaultMutation(async () => {
      await dbContext.sqliteClient!.items.restore(item);
    });

    await loadItems();
    emitter.emit('itemChanged');

    toast.success(t('items.recentlyDeleted.itemRestored'));
  }, [dbContext.sqliteClient, executeVaultMutation, loadItems, t]);

  /**
   * Permanently delete an item.
   */
  const handlePermanentDelete = useCallback(async (): Promise<void> => {
    if (!dbContext.sqliteClient || !selectedItem) {
      return;
    }

    await executeVaultMutation(async () => {
      await dbContext.sqliteClient!.items.permanentlyDelete(selectedItem);
    });

    await loadItems();
    emitter.emit('itemChanged');
    setShowConfirmDelete(false);
    setSelectedItem(null);

    toast.success(t('items.recentlyDeleted.itemDeleted'));
  }, [dbContext.sqliteClient, executeVaultMutation, loadItems, selectedItem, t]);

  /**
   * Empty all items from Recently Deleted (permanent delete all).
   */
  const handleEmptyAll = useCallback(async (): Promise<void> => {
    if (!dbContext.sqliteClient) {
      return;
    }

    await executeVaultMutation(async () => {
      for (const item of items) {
        await dbContext.sqliteClient!.items.permanentlyDelete(item);
      }
    });

    await loadItems();
    emitter.emit('itemChanged');
    setShowConfirmEmptyAll(false);

    toast.success(t('items.recentlyDeleted.allItemsDeleted'));
  }, [dbContext.sqliteClient, executeVaultMutation, items, loadItems, t]);

  /**
   * Handle closing the delete confirmation modal.
   */
  const handleCloseDeleteModal = useCallback((): void => {
    setShowConfirmDelete(false);
    setSelectedItem(null);
  }, []);

  const canEmptyAll = !isLoadingItems && items.length > 0;

  // Empty all button in the header on Android; iOS uses a native bar button item (the toolbar below).
  useEffect(() => {
    if (Platform.OS === 'ios') {
      return;
    }
    navigation.setOptions({
      /**
       * Empty all button, while there are items to delete.
       */
      headerRight: (): React.ReactNode => (canEmptyAll ? (
        <TouchableOpacity style={{ padding: 8, marginRight: 8 }} onPress={() => setShowConfirmEmptyAll(true)} accessibilityRole="button" accessibilityLabel={t('common.deleteAll')}>
          <MaterialIcons name="delete-sweep" size={24} color={colors.destructive} />
        </TouchableOpacity>
      ) : null),
    });
  }, [navigation, canEmptyAll, colors.destructive, t]);

  const styles = StyleSheet.create({
    headerText: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 16,
    },
    emptyContainer: {
      alignItems: 'center',
      paddingTop: 40,
    },
    emptyTitle: {
      color: colors.textMuted,
      fontSize: 16,
      marginBottom: 8,
    },
    emptyDescription: {
      color: colors.textMuted,
      fontSize: 14,
      opacity: 0.7,
      textAlign: 'center',
    },
    itemCard: {
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      marginBottom: 8,
      padding: 12,
    },
    itemContent: {
      alignItems: 'center',
      flexDirection: 'row',
    },
    itemLogo: {
      height: 32,
      marginRight: 12,
      width: 32,
    },
    itemInfo: {
      flex: 1,
    },
    itemName: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 4,
    },
    itemExpiry: {
      color: colors.textMuted,
      fontSize: 14,
    },
    itemExpiryWarning: {
      color: colors.warning,
    },
    itemActions: {
      flexDirection: 'row',
      gap: 4,
    },
    restoreButton: {
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingVertical: 5,
    },
    restoreButtonText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '500',
    },
    deleteButton: {
      borderRadius: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    deleteButtonText: {
      color: colors.destructive,
      fontSize: 14,
      fontWeight: '500',
    },
    loadingContainer: {
      alignItems: 'center',
      flex: 1,
      justifyContent: 'center',
      paddingTop: headerInset,
    },
  });

  /**
   * Render an item card.
   */
  const renderItem = (item: DisplayItem<ItemWithDeletedAt>): React.ReactElement => {
    const daysRemaining = item.DeletedAt ? getDaysRemaining(item.DeletedAt) : TRASH_RETENTION_DEFAULT_DAYS;

    return (
      <View key={scopedKey(item.ManifestId, item.Id)} style={styles.itemCard}>
        <View style={styles.itemContent}>
          {/* Item logo */}
          <ItemIcon item={item} style={styles.itemLogo} />

          {/* Item info */}
          <View style={styles.itemInfo}>
            <Text style={styles.itemName} numberOfLines={1}>
              {item.Name || t('items.untitled')}
            </Text>
            <Text style={[
              styles.itemExpiry,
              daysRemaining <= 3 && styles.itemExpiryWarning
            ]}>
              {daysRemaining > 0
                ? t('items.recentlyDeleted.daysRemaining', { count: daysRemaining })
                : t('items.recentlyDeleted.expiringSoon')}
            </Text>
          </View>

          {/* Action buttons */}
          <View style={styles.itemActions}>
            <TouchableOpacity
              style={styles.restoreButton}
              onPress={() => handleRestore(item)}
            >
              <Text style={styles.restoreButtonText}>
                {t('items.recentlyDeleted.restore')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => {
                setSelectedItem({ Id: item.Id, ManifestId: item.ManifestId });
                setShowConfirmDelete(true);
              }}
            >
              <Text style={styles.deleteButtonText}>
                {t('common.delete')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <ThemedContainer>
      {Platform.OS === 'ios' && canEmptyAll && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="trash" tintColor={colors.destructive} onPress={() => setShowConfirmEmptyAll(true)}>{t('common.deleteAll')}</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}

      {isLoadingItems ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ThemedScrollView>
          {items.length > 0 ? (
            <>
              <ThemedText style={styles.headerText}>
                {t('items.recentlyDeleted.description', { days: TRASH_RETENTION_DEFAULT_DAYS })}
              </ThemedText>
              {items.map(renderItem)}
            </>
          ) : (
            <View style={styles.emptyContainer}>
              <ThemedText style={styles.emptyTitle}>
                {t('items.recentlyDeleted.noItems')}
              </ThemedText>
              <ThemedText style={styles.emptyDescription}>
                {t('items.recentlyDeleted.noItemsDescription', { days: TRASH_RETENTION_DEFAULT_DAYS })}
              </ThemedText>
            </View>
          )}
        </ThemedScrollView>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmDialog
        isVisible={showConfirmDelete && !!selectedItem}
        title={t('items.recentlyDeleted.confirmDeleteTitle')}
        message={t('items.recentlyDeleted.confirmDeleteMessage')}
        buttons={[
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('items.recentlyDeleted.deletePermanently'), style: 'destructive', onPress: handlePermanentDelete },
        ]}
        onClose={handleCloseDeleteModal}
      />

      {/* Confirm Empty All Modal */}
      <ConfirmDialog
        isVisible={showConfirmEmptyAll}
        title={t('items.recentlyDeleted.confirmEmptyAllTitle')}
        message={t('items.recentlyDeleted.confirmEmptyAllMessage', { count: items.length })}
        buttons={[
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('common.deleteAll'), style: 'destructive', onPress: handleEmptyAll },
        ]}
        onClose={() => setShowConfirmEmptyAll(false)}
      />
    </ThemedContainer>
  );
}
