import { scopedKey, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { prepareItemForDisplay } from '@aliasvault/client/items/ItemPreparation';
import { getFieldValue, FieldKey } from '@aliasvault/models/vault';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View, Text, StyleSheet, Linking, Platform, Pressable, RefreshControl, Share, TouchableOpacity } from 'react-native';
import ContextMenu, { type ContextMenuAction } from 'react-native-context-menu-view';
import { toast } from 'sonner-native';

import { copyToClipboardWithExpiration } from '@/utils/ClipboardUtility';
import type { DisplayItem } from '@/utils/DisplayItem';
import emitter, { type ItemChangedEvent } from '@/utils/EventEmitter';
import { itemEditRoute, itemMergeRoute, itemRoute } from '@/utils/ItemRoute';

import { useColors } from '@/hooks/useColorScheme';
import { useItemMove } from '@/hooks/useItemMove';
import { useNavigationDebounce } from '@/hooks/useNavigationDebounce';
import { usePersonalManifestId } from '@/hooks/usePersonalManifestId';
import { useVaultMutate } from '@/hooks/useVaultMutate';
import { useVaultRefresh } from '@/hooks/useVaultRefresh';

import { FolderBreadcrumb } from '@/components/folders/FolderBreadcrumb';
import { AliasDetails } from '@/components/items/details/AliasDetails';
import { AttachmentSection } from '@/components/items/details/AttachmentSection';
import { CustomFieldsSection } from '@/components/items/details/CustomFieldsSection';
import { EmailPreview } from '@/components/items/details/EmailPreview';
import { FieldSectionDetails } from '@/components/items/details/FieldSectionDetails';
import { NotesSection } from '@/components/items/details/NotesSection';
import { TotpSection } from '@/components/items/details/TotpSection';
import { ItemIcon } from '@/components/items/ItemIcon';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { UiIcon } from '@/components/ui/UiIcon';
import { useDb } from '@/context/DbContext';
import { useDialog } from '@/context/DialogContext';
import { LocalPreferencesService } from '@/services/LocalPreferencesService';

import type { Folder } from '@aliasvault/client/database/repositories/FolderRepository';
import type { NativeSyntheticEvent } from 'react-native';
import type { ContextMenuOnPressNativeEvent } from 'react-native-context-menu-view';

/**
 * Empty header background for the iPhone Duo rail pose.
 */
const noHeaderBackground = (): null => null;

/**
 * Item details screen.
 */
export default function ItemDetailsScreen() : React.ReactNode {
  const { id, manifestId } = useLocalSearchParams<{ manifestId: string; id: string }>();
  const [itemRef, setItemRef] = useState<ItemRef>({ Id: id, ManifestId: manifestId });
  const [item, setItem] = useState<DisplayItem | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const dbContext = useDb();
  const { executeVaultMutation } = useVaultMutate();
  const { showConfirm } = useDialog();
  const personalManifestId = usePersonalManifestId();
  const navigation = useNavigation();
  const colors = useColors();
  const verticalBarEdge = useVerticalBarEdgeIOS();
  const router = useRouter();
  const navigate = useNavigationDebounce();
  const { t } = useTranslation();

  /**
   * Handle the edit button press.
   */
  const handleEdit = useCallback(() : void => {
    navigate(() => router.push(itemEditRoute(itemRef)));
  }, [itemRef, router, navigate]);

  /**
   * Load the item, returns false when it no longer exists.
   */
  const loadItem = useCallback(async () : Promise<boolean> => {
    if (!dbContext.dbAvailable) {
      return true;
    }

    try {
      const [result, allFolders] = await Promise.all([dbContext.sqliteClient!.items.getById(itemRef), dbContext.sqliteClient!.folders.getAll()]);
      setItem(result ? prepareItemForDisplay(result, t) : null);
      setFolders(allFolders);
      return result !== null;
    } catch (err) {
      console.error('Error loading item:', err);
      return true;
    } finally {
      setIsLoading(false);
    }
  }, [itemRef, dbContext.dbAvailable, dbContext.sqliteClient, t]);

  /**
   * Reload the item after a pull-to-refresh sync, leaving the screen when it was deleted elsewhere.
   */
  const reloadAfterSync = useCallback(async () : Promise<void> => {
    if (!await loadItem()) {
      router.back();
    }
  }, [loadItem, router]);

  const { refreshing, onRefresh } = useVaultRefresh(reloadAfterSync);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loadItem is async; setState only fires after data is fetched
    loadItem();

    // Add listener for item changes
    const itemChangedSub = emitter.addListener('itemChanged', async (change?: ItemChangedEvent) => {
      if (!change || scopedKey(change.previous.ManifestId, change.previous.Id) !== scopedKey(itemRef.ManifestId, itemRef.Id)) {
        return;
      }
      if (change.current && change.current.ManifestId !== itemRef.ManifestId) {
        // The edit moved the item to another manifest: follow it, which reloads.
        setItemRef(change.current);
        return;
      }
      await loadItem();
    });

    return () : void => {
      itemChangedSub.remove();
      toast.dismiss();
    };
  }, [itemRef, loadItem]);

  // A move into or out of a shared folder lands the item in another manifest; the item changed listener above follows it.
  const { startMove, movePickerElement } = useItemMove({
    folders,
    personalManifestId,
    /**
     * Report the move, so this screen and the list reload.
     */
    onMoved: async (moved) => {
      emitter.emit('itemChanged', { previous: itemRef, current: moved[0] } as ItemChangedEvent);
    },
  });

  /**
   * Duplicate the item and open the copy.
   */
  const handleDuplicate = useCallback(async (): Promise<void> => {
    let duplicate: ItemRef | null = null;
    try {
      await executeVaultMutation(async () => {
        duplicate = await dbContext.sqliteClient!.items.duplicate(itemRef);
      });
    } catch (err) {
      console.error('Failed to duplicate item:', err);
      toast.error(t('common.errors.unknownError'));
      return;
    }
    emitter.emit('itemChanged');
    const created = duplicate as ItemRef | null;
    if (created) {
      navigate(() => router.push(itemRoute(created)));
    }
  }, [itemRef, dbContext.sqliteClient, executeVaultMutation, navigate, router, t]);

  /**
   * Open the folder picker to move the item.
   */
  const handleMove = useCallback((): void => {
    const folderId = item?.FolderId;
    startMove([{ Id: itemRef.Id, ManifestId: itemRef.ManifestId, FolderId: folderId ?? null }], folderId ? { Id: folderId, ManifestId: itemRef.ManifestId } : null);
  }, [item?.FolderId, itemRef, startMove]);

  /**
   * Open the merge screen for the item.
   */
  const handleMerge = useCallback((): void => {
    navigate(() => router.push(itemMergeRoute(itemRef)));
  }, [itemRef, navigate, router]);

  /**
   * Confirm, then move the item to the trash and leave the screen.
   */
  const handleDelete = useCallback((): void => {
    /**
     * Trash the item and go back.
     */
    const deleteItem = async (): Promise<void> => {
      await executeVaultMutation(async () => {
        await dbContext.sqliteClient!.items.trash(itemRef);
      });
      emitter.emit('itemChanged', { previous: itemRef } as ItemChangedEvent);
      // Leaving the screen dismisses its toasts, so show this one after that.
      setTimeout(() => toast.success(t('items.toasts.itemDeleted')), 200);
      router.back();
    };
    showConfirm(t('items.deleteItem'), t('items.deleteConfirm'), t('common.delete'), deleteItem, { confirmStyle: 'destructive' });
  }, [itemRef, dbContext.sqliteClient, executeVaultMutation, showConfirm, router, t]);

  // Header buttons on Android: edit and the ⋮ menu, which Android puts last. On iOS they are native bar button items (the toolbar below), which the iPhone Duo bar rail picks up.
  useEffect(() => {
    if (Platform.OS === 'ios') {
      return;
    }
    /**
     * Duplicate without waiting.
     */
    const duplicate = (): void => void handleDuplicate();
    const entries: Array<{ action: ContextMenuAction; run: () => void }> = [
      { action: { title: t('common.duplicate'), icon: 'ic_ui_document_duplicate' }, run: duplicate },
      { action: { title: t('items.selection.move'), icon: 'ic_ui_folder' }, run: handleMove },
      { action: { title: t('items.merge.action'), icon: 'ic_ui_merge' }, run: handleMerge },
      { action: { title: t('common.delete'), icon: 'ic_ui_trash', destructive: true }, run: handleDelete },
    ];
    navigation.setOptions({
      /**
       * Header right buttons.
       */
      headerRight: (): React.ReactNode => (
        <View style={styles.headerRightContainer}>
          <RobustPressable onPress={handleEdit} style={styles.headerRightButton}>
            <MaterialIcons name="edit" size={24} color={colors.primary} />
          </RobustPressable>
          <ContextMenu actions={entries.map(entry => entry.action)} onPress={(event) => entries[event.nativeEvent.index]?.run()} dropdownMenuMode>
            <Pressable onPress={() => undefined} style={styles.headerRightButton} android_ripple={{ color: colors.accentBorder, borderless: true, radius: 22 }} accessibilityRole="button" accessibilityLabel={t('common.moreOptions')}>
              <MaterialIcons name="more-vert" size={24} color={colors.primary} />
            </Pressable>
          </ContextMenu>
        </View>
      ),
    });
  }, [navigation, handleEdit, handleDuplicate, handleMove, handleMerge, handleDelete, colors.primary, colors.accentBorder, t]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#f97316" />
      </View>
    );
  }

  if (!item) {
    return null;
  }

  // Extract the website URL field for display
  const urlFields = item.Fields.filter(field => field.FieldKey === FieldKey.LoginUrl && field.Value);

  // Get email for EmailPreview
  const email = getFieldValue(item, FieldKey.LoginEmail);

  /**
   * Helper function to copy URL to clipboard with auto-clear
   */
  const copyUrlToClipboard = async (url: string): Promise<void> => {
    try {
      // Get clipboard clear timeout from settings
      const timeoutSeconds = await LocalPreferencesService.getClipboardClearTimeout();

      // Use centralized clipboard utility
      await copyToClipboardWithExpiration(url, timeoutSeconds);

      if (Platform.OS === 'ios') {
        toast.success(t('items.toasts.urlCopied'));
      }
    } catch (error) {
      console.error('Failed to copy URL to clipboard:', error);
    }
  };

  /**
   * Handles the context menu action for URLs
   */
  const handleUrlContextMenuAction = async (
    event: NativeSyntheticEvent<ContextMenuOnPressNativeEvent>,
    url: string
  ): Promise<void> => {
    const { name } = event.nativeEvent;

    switch (name) {
      case t('items.urlContextMenu.copyLink'):
        await copyUrlToClipboard(url);
        break;
      case t('items.urlContextMenu.openLink'):
        await Linking.openURL(url);
        break;
      case t('items.urlContextMenu.shareLink'):
        try {
          await Share.share({
            message: url,
            url: Platform.OS === 'ios' ? url : undefined,
          });
        } catch (error) {
          console.error('Failed to share URL:', error);
        }
        break;
    }
  };

  /**
   * Get context menu actions for URL
   */
  const getUrlMenuActions = (): {
    title: string;
    systemIcon: string;
  }[] => [
    {
      title: t('items.urlContextMenu.copyLink'),
      systemIcon: Platform.select({
        ios: 'doc.on.doc',
        android: 'baseline_content_copy',
        default: 'doc.on.doc',
      }),
    },
    {
      title: t('items.urlContextMenu.openLink'),
      systemIcon: Platform.select({
        ios: 'arrow.up.right.square',
        android: 'baseline_open_in_new',
        default: 'arrow.up.right.square',
      }),
    },
    {
      title: t('items.urlContextMenu.shareLink'),
      systemIcon: Platform.select({
        ios: 'square.and.arrow.up',
        android: 'baseline_share',
        default: 'square.and.arrow.up',
      }),
    },
  ];

  /**
   * Render all URL values from URL fields.
   */
  const renderUrls = (): React.ReactNode => {
    if (urlFields.length === 0) {
      return null;
    }

    return (
      <View style={styles.urlContainer}>
        {urlFields.flatMap((urlField) => {
          // Handle both single string and array of strings
          const urlValues = Array.isArray(urlField.Value) ? urlField.Value : [urlField.Value];

          return urlValues.map((urlValue, idx) => {
            const isValidUrl = /^https?:\/\//i.test(urlValue);
            const key = `${urlField.FieldKey}-${idx}`;

            return isValidUrl ? (
              <ContextMenu
                key={key}
                title={t('items.urlContextMenu.title')}
                actions={getUrlMenuActions()}
                onPress={(event) => handleUrlContextMenuAction(event, urlValue)}
                previewBackgroundColor={colors.accentBackground}
              >
                <View style={styles.urlContextWrapper}>
                  <TouchableOpacity
                    onPress={() => Linking.openURL(urlValue)}
                    onLongPress={() => {
                      // Ignore long press to prevent context menu long press from triggering the press.
                    }}
                    activeOpacity={0.7}
                    hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
                  >
                    <Text style={[styles.serviceUrl, { color: colors.primary }]}>
                      {urlValue}
                    </Text>
                  </TouchableOpacity>
                </View>
              </ContextMenu>
            ) : (
              <Text key={key} style={[styles.serviceUrl, { color: colors.textMuted }]}>
                {urlValue}
              </Text>
            );
          });
        })}
      </View>
    );
  };

  return (
    <ThemedContainer>
      {/* In the iPhone Duo rail pose the back and edit buttons live in the rail, so the top bar is dropped. */}
      <Stack.Screen options={verticalBarEdge === null ? { title: t('items.view.viewItemTitle') } : { title: '', headerShown: false, headerBackground: noHeaderBackground }} />
      {Platform.OS === 'ios' && (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel={t('common.moreOptions')}>
            <Stack.Toolbar.Menu inline>
              <Stack.Toolbar.MenuAction icon="plus.square.on.square" onPress={() => void handleDuplicate()}>{t('common.duplicate')}</Stack.Toolbar.MenuAction>
              <Stack.Toolbar.MenuAction icon="folder" onPress={handleMove}>{t('items.selection.move')}</Stack.Toolbar.MenuAction>
              <Stack.Toolbar.MenuAction icon="arrow.triangle.merge" onPress={handleMerge}>{t('items.merge.action')}</Stack.Toolbar.MenuAction>
            </Stack.Toolbar.Menu>
            <Stack.Toolbar.Menu inline>
              <Stack.Toolbar.MenuAction icon="trash" destructive onPress={handleDelete}>{t('common.delete')}</Stack.Toolbar.MenuAction>
            </Stack.Toolbar.Menu>
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.Button icon="pencil" onPress={handleEdit}>{t('common.edit')}</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      <ThemedScrollView
        contentContainerStyle={verticalBarEdge !== null ? styles.scrollContentNoHeader : undefined}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {/* Folder breadcrumb navigation */}
        <FolderBreadcrumb folder={item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null} />

        <ThemedView style={styles.header}>
          <ItemIcon item={item} style={styles.logo} />
          <View style={styles.headerText}>
            <ThemedText type="title" style={styles.serviceName}>
              {item.Name}
            </ThemedText>
            {renderUrls()}
            {item.IsHiddenFromAutofill && (
              <View style={styles.hiddenFromAutofill} testID="item-autofill-hidden">
                <UiIcon name="eye-off" size={13} color={colors.textMuted} />
                <ThemedText style={[styles.hiddenFromAutofillText, { color: colors.textMuted }]}>{t('items.autofillVisibility.hidden')}</ThemedText>
              </View>
            )}
          </View>
        </ThemedView>
        <EmailPreview email={email} manifestId={item.ManifestId} />
        <TotpSection item={item} />
        <FieldSectionDetails item={item} />
        <AliasDetails item={item} />
        <NotesSection item={item} />
        <CustomFieldsSection item={item} />
        <AttachmentSection item={item} />
      </ThemedScrollView>
      {movePickerElement}
    </ThemedContainer>
  );
}

const styles = StyleSheet.create({
  hiddenFromAutofill: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    marginTop: 4,
  },
  hiddenFromAutofillText: {
    fontSize: 12,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  headerRightButton: {
    padding: 10,
  },
  headerRightButtonPressed: {
    padding: 10,
    opacity: 0.8,
  },
  headerRightContainer: {
    flexDirection: 'row',
  },
  headerText: {
    flex: 1,
  },
  loadingContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  logo: {
    height: 48,
    width: 48,
  },
  scrollContentNoHeader: {
    paddingTop: 0,
  },
  serviceName: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  serviceUrl: {
    fontSize: 14,
  },
  urlContainer: {
    gap: 2,
  },
  urlContextWrapper: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginVertical: -6,
    marginHorizontal: -12,
  },
});