import { scopedKey, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { CredentialSortOrder } from '@aliasvault/client/database/repositories/SettingsRepository';
import { selectedItemKey, toSelectedItem } from '@aliasvault/client/items/BulkItemActions';
import { compareFolderNames, getRecursiveItemCount, isSharedFolder } from '@aliasvault/client/items/FolderUtils';
import { ItemFilter, applySearchFilter, applyTypeFilter, countItemFilters, isItemTypeFilter, type ItemFilterType } from '@aliasvault/client/items/ItemFilters';
import { sortItems } from '@aliasvault/client/items/ItemSort';
import { itemTypeTitleKey } from '@aliasvault/client/items/ItemTypeRegistry';
import { type ItemType } from '@aliasvault/models/vault';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useNavigation } from 'expo-router';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, Platform, Animated, TouchableOpacity, View, RefreshControl, type FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';

import { isCredentialExchangeAvailable } from '@/utils/CredentialExchange';
import type { DisplayItem } from '@/utils/DisplayItem';
import emitter from '@/utils/EventEmitter';
import { folderRoute } from '@/utils/FolderRoute';
import { HapticsUtility } from '@/utils/HapticsUtility';
import { itemRoute } from '@/utils/ItemRoute';

import { useLayoutChangeCache } from '@/hooks/layout/useLayoutChangeCache';
import { usePaneRouter } from '@/hooks/layout/usePaneRouter';
import { useRailSideBleed } from '@/hooks/layout/useRailSideFlush';
import { useScrollSelectedIntoFlatList } from '@/hooks/layout/useScrollSelectedIntoView';
import { useSetScreenOptions } from '@/hooks/layout/useTwoPane';
import { useAppReviewPrompt } from '@/hooks/useAppReviewPrompt';
import { useColors } from '@/hooks/useColorScheme';
import { useFolderActions } from '@/hooks/useFolderActions';
import { useImportFromOtherApp } from '@/hooks/useImportFromOtherApp';
import { useItemMove } from '@/hooks/useItemMove';
import { useRecencyGroupStarts } from '@/hooks/useItemSort';
import { useListSelection } from '@/hooks/useListSelection';
import { useMinDurationLoading } from '@/hooks/useMinDurationLoading';
import { useNavigationDebounce } from '@/hooks/useNavigationDebounce';
import { usePersonalManifestId } from '@/hooks/usePersonalManifestId';
import { useScreenParams } from '@/hooks/useScreenParams';
import { useSharedFolders } from '@/hooks/useSharedFolders';
import { useVaultMutate } from '@/hooks/useVaultMutate';
import { useVaultRefresh } from '@/hooks/useVaultRefresh';
import { useVaultSync } from '@/hooks/useVaultSync';

import Logo from '@/assets/images/logo.svg';
import { ListMenu } from '@/components/common/ListMenu';
import { SELECTION_BAR_SPACE } from '@/components/common/SelectionBar';
import { FolderModal } from '@/components/folders/FolderModal';
import { FolderPill, type FolderWithCount } from '@/components/folders/FolderPill';
import { AddItemFab } from '@/components/items/AddItemFab';
import { ItemCard } from '@/components/items/ItemCard';
import { ItemFilterMenu } from '@/components/items/ItemFilterMenu';
import { ItemRecencyGroupHeader } from '@/components/items/ItemRecencyGroupHeader';
import { ItemSelectionBar } from '@/components/items/ItemSelectionBar';
import { ItemTypeEmptyState } from '@/components/items/ItemTypeEmptyState';
import { ItemTypePickerSheet } from '@/components/items/ItemTypePickerSheet';
import { SharedFolderInvitationModal } from '@/components/sharing/SharedFolderInvitationModal';
import { UnavailableFolders } from '@/components/sharing/UnavailableFolders';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';
import { AndroidHeader } from '@/components/ui/AndroidHeader';
import { CollapsibleHeader, useCollapsibleHeaderHeight, useCollapsibleHeaderScroll } from '@/components/ui/CollapsibleHeader';
import { SearchField } from '@/components/ui/SearchField';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { TAB_TITLE_TEXT_STYLE } from '@/components/ui/TitleContainer';
import { TwoPaneRoot } from '@/components/ui/TwoPaneLayout';
import { useApp } from '@/context/AppContext';
import { useDb } from '@/context/DbContext';
import { LocalPreferencesService } from '@/services/LocalPreferencesService';

import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';

/**
 * Items screen - main vault items list.
 */
export function ItemsScreen(): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const navigate = useNavigationDebounce();
  const importFromOtherApp = useImportFromOtherApp();
  const { scroll: headerScroll, onScroll: onHeaderScroll } = useCollapsibleHeaderScroll();
  const navigation = useNavigation();
  const setScreenOptions = useSetScreenOptions();
  const insets = useSafeAreaInsets();
  const headerHeight = useCollapsibleHeaderHeight();
  const railSideBleed = useRailSideBleed();
  const flatListRef = useRef<FlatList<DisplayItem | null>>(null);
  const router = usePaneRouter();
  const { itemUrl } = useScreenParams<{ itemUrl?: string }>();
  const { cached, save: saveLoaded } = useLayoutChangeCache<{ items: DisplayItem[]; folders: Folder[]; deletedCount: number; sortOrder: CredentialSortOrder }>('items');
  const [itemsList, setItemsList] = useState<DisplayItem[]>(cached?.items ?? []);
  const [folders, setFolders] = useState<Folder[]>(cached?.folders ?? []);
  const personalManifestId = usePersonalManifestId();
  const [isLoadingItems, setIsLoadingItems] = useMinDurationLoading(cached === undefined, 200);
  const [hasLoadedItems, setHasLoadedItems] = useState(cached !== undefined);
  const { executeVaultMutation } = useVaultMutate();
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFolderId, setNewFolderId] = useState<string | null>(null);
  const [isTypePickerOpen, setIsTypePickerOpen] = useState(false);
  const shared = useSharedFolders();
  const folderActions = useFolderActions({ folders, items: itemsList, shared });
  const { syncVault } = useVaultSync();
  const [openInvitationId, setOpenInvitationId] = useState<string | null>(null);

  // Search and filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<ItemFilterType>(ItemFilter.All);
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [sortOrder, setSortOrder] = useState<CredentialSortOrder>(cached?.sortOrder ?? CredentialSortOrder.NewestFirst);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showFolderItems, setShowFolderItems] = useState(true);

  // Recently deleted count state
  const [recentlyDeletedCount, setRecentlyDeletedCount] = useState(cached?.deletedCount ?? 0);

  // Scoped key (manifest and id) of a freshly duplicated item that gets scrolled into view and briefly highlighted
  const [highlightedItemKey, setHighlightedItemKey] = useState<string | null>(null);

  const authContext = useApp();
  const dbContext = useDb();

  // Prompt for a store review when the app has been installed and used long enough and supported by the current platform.
  useAppReviewPrompt(hasLoadedItems);

  const isAuthenticated = authContext.isLoggedIn;
  const isDatabaseAvailable = dbContext.dbAvailable;

  /*
   * Handle deep link itemUrl parameter - populate search field.
   */
  useEffect(() => {
    if (itemUrl) {
      const decodedUrl = decodeURIComponent(itemUrl);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing search query with external deep-link parameter
      setSearchQuery(decodedUrl);
    }
  }, [itemUrl]);

  /*
   * Save search query to local storage whenever it changes.
   * This allows restoring it when navigating back from item details.
   */
  useEffect(() => {
    LocalPreferencesService.setLastSearchQuery(searchQuery);
  }, [searchQuery]);

  /*
   * Restore search query when screen gains focus (e.g., coming back from item details).
   */
  useEffect(() => {
    const unsubscribeFocus = navigation.addListener('focus', async () => {
      /*
       * Only restore search query if we don't have a deep link.
       * Deep links should take precedence.
       */
      if (!itemUrl) {
        const savedQuery = await LocalPreferencesService.getLastSearchQuery();
        if (savedQuery) {
          setSearchQuery(savedQuery);
        }
      }
    });

    return unsubscribeFocus;
  }, [navigation, itemUrl]);

  // Load saved showFolderItems preference from LocalPreferencesService
  useEffect(() => {
    /**
     * Load the show folders preference from LocalPreferencesService.
     */
    const loadShowFoldersPreference = async (): Promise<void> => {
      try {
        const stored = await LocalPreferencesService.getShowFolders();
        setShowFolderItems(stored);
      } catch {
        // Ignore storage errors, use default value
      }
    };
    loadShowFoldersPreference();
  }, []);

  /**
   * Get folders with item counts for display.
   * Counts respect the active type/feature filter so the folder badge always matches
   * the number of items the user will see when navigating into the folder.
   */
  const foldersWithCounts = useMemo((): FolderWithCount[] => {
    // Don't show folders when searching
    if (searchQuery) {
      return [];
    }

    // Apply the active type/feature filter to the items used for counting.
    const itemsForCount = applyTypeFilter(itemsList, filterType);

    // Return only root-level folders (no parent) with recursive counts, sorted alphabetically
    return folders
      .filter(folder => !folder.ParentFolderId) // Only root-level folders
      .map(folder => ({
        id: folder.Id,
        manifestId: folder.ManifestId,
        name: folder.Name,
        itemCount: getRecursiveItemCount(folder, itemsForCount, folders),
        isShared: isSharedFolder(folder, personalManifestId)
      }))
      .sort((a, b) => compareFolderNames(a.name, b.name));
  }, [folders, itemsList, searchQuery, filterType, personalManifestId]);

  /**
   * How many items each filter matches in the whole vault.
   */
  const filterCounts = useMemo(() => countItemFilters(itemsList), [itemsList]);

  /**
   * Get the title based on the active filter.
   */
  const getFilterTitle = useCallback((): string => {
    switch (filterType) {
      case ItemFilter.Passkeys:
        return t('common.passkeys');
      case ItemFilter.Attachments:
        return t('common.attachments');
      case ItemFilter.Totp:
        return t('items.filters.totp');
      case ItemFilter.All:
        return t('items.title');
      default:
        if (isItemTypeFilter(filterType)) {
          const titleKey = itemTypeTitleKey(filterType);
          if (titleKey) {
            return t(titleKey);
          }
        }
        return t('items.title');
    }
  }, [filterType, t]);

  /**
   * Check if all items are in folders (no items at root level but items exist in folders).
   * This is used to show a helpful message when the user has imported credentials that were all in folders.
   */
  const hasItemsInFoldersOnly = useMemo(() => {
    return itemsList.length > 0 && itemsList.every((item: DisplayItem) => item.FolderId !== null);
  }, [itemsList]);

  const isSearching = searchQuery !== '';

  /**
   * Items filtered by folder and type, in the sort order, before the search.
   */
  const viewItems = useMemo(() => {
    /*
     * When showing folders (checkbox ON): only show root items (exclude items in folders)
     * When not showing folders (checkbox OFF): show all items flat
     */
    const folderScoped = !isSearching && showFolderItems
      ? itemsList.filter(item => !item.FolderId)
      : itemsList;

    return sortItems(applyTypeFilter(folderScoped, filterType), sortOrder);
  }, [itemsList, isSearching, filterType, showFolderItems, sortOrder]);

  /**
   * The listed items: the view items, or while searching the matches by relevance (equal matches in the sort order).
   */
  const sortedItems = useMemo(() => applySearchFilter(viewItems, searchQuery), [viewItems, searchQuery]);
  const groupStarts = useRecencyGroupStarts(sortedItems, sortOrder, isSearching);

  const selection = useListSelection(sortedItems, toSelectedItem, selectedItemKey);
  const { exit: exitSelection, toggle: toggleSelected, enter: enterSelection } = selection;

  /**
   * Toggle grouping the items into folders from the list menu, and remember it.
   */
  const toggleShowFolders = useCallback((): void => {
    setShowFolderItems(!showFolderItems);
    LocalPreferencesService.setShowFolders(!showFolderItems);
  }, [showFolderItems]);

  /**
   * Toggle one row from a tap or long-press; stable, so the memoized cards don't re-render for it.
   */
  const toggleItem = useCallback((entry: DisplayItem): void => toggleSelected(entry, false), [toggleSelected]);

  /**
   * Start selection mode with one row selected, from its context menu.
   */
  const selectFromMenu = useCallback((entry: DisplayItem): void => enterSelection(entry), [enterSelection]);

  // Leave selection mode when the list changes underneath it (search, filter, folder grouping).
  useEffect(() => {
    exitSelection();
  }, [searchQuery, filterType, showFolderItems, exitSelection]);

  /**
   * Load items (credentials), folders, and recently deleted count.
   */
  const loadItems = useCallback(async (): Promise<void> => {
    try {
      const [items, loadedFolders, deletedCount, savedSortOrder] = await Promise.all([
        dbContext.sqliteClient!.items.getAll(),
        dbContext.sqliteClient!.folders.getAll(),
        dbContext.sqliteClient!.items.getRecentlyDeletedCount(),
        dbContext.sqliteClient!.settings.getCredentialsSortOrder()
      ]);
      setItemsList(items);
      setFolders(loadedFolders);
      setRecentlyDeletedCount(deletedCount);
      setSortOrder(savedSortOrder);
      saveLoaded({ items, folders: loadedFolders, deletedCount, sortOrder: savedSortOrder });
      setIsLoadingItems(false);
      setHasLoadedItems(true);
    } catch (err) {
      console.error('Error loading items:', err);
      const errorMessage = err instanceof Error ? err.message : String(err);
      const errorStack = err instanceof Error ? err.stack ?? '' : '';
      router.replace({
        pathname: '/vault-error',
        params: { errorMessage, errorStack, errorSource: 'items' },
      });
    }
  }, [dbContext.sqliteClient, setIsLoadingItems, saveLoaded, router]);

  useEffect(() => {
    const tabPressSub = emitter.addListener('tabPress', (routeName: string) => {
      if (routeName === 'items' && navigation.isFocused()) {
        // Reset search and scroll to top when tapping the tab again
        setSearchQuery('');
        flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
      }
    });

    // Add listener for item/credential changes
    const itemChangedSub = emitter.addListener('itemChanged', async () => {
      await loadItems();
    });
    const itemUsedSub = emitter.addListener('itemUsed', async () => {
      await loadItems();
    });
    const searchVaultSub = emitter.addListener('searchVault', (query: string) => {
      setSearchQuery(query);
    });

    return (): void => {
      tabPressSub.remove();
      itemChangedSub.remove();
      itemUsedSub.remove();
      searchVaultSub.remove();
    };
  }, [loadItems, navigation]);

  const { refreshing, onRefresh } = useVaultRefresh(loadItems, setIsLoadingItems);

  useEffect(() => {
    if (!isAuthenticated || !isDatabaseAvailable) {
      return;
    }

    // With cached data the list is already shown and only refreshes.
    if (cached === undefined) {
      setIsLoadingItems(true);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loadItems is async; setState only fires after data is fetched
    loadItems();
  }, [isAuthenticated, isDatabaseAvailable, loadItems, setIsLoadingItems, cached]);

  /*
   * Reload once a sync completes, so newly synced data shows up without a manual pull-to-refresh.
   */
  useEffect(() => {
    const vaultSyncedSub = emitter.addListener('vaultSynced', () => {
      if (isAuthenticated && isDatabaseAvailable) {
        loadItems();
      }
    });

    return (): void => {
      vaultSyncedSub.remove();
    };
  }, [isAuthenticated, isDatabaseAvailable, loadItems]);

  // Set header for Android
  useEffect(() => {
    setScreenOptions({
      /**
       * Define custom header which is shown on Android. iOS displays the custom CollapsibleHeader component instead.
       */
      headerTitle: (): React.ReactNode => {
        if (Platform.OS === 'android') {
          return (
            <AndroidHeader
              title={getFilterTitle()}
              subtitle={`(${sortedItems.length})`}
              onTitlePress={() => setShowFilterMenu(prev => !prev)}
              isDropdownOpen={showFilterMenu}
            />
          );
        }
        return <Text>{t('items.title')}</Text>;
      },
      /**
       * List menu button in the header (Android only, iOS uses inline button).
       */
      headerRight: (): React.ReactNode => {
        if (Platform.OS === 'android') {
          return (
            <TouchableOpacity
              style={{ padding: 8, marginRight: 8 }}
              onPress={() => setShowSortMenu(prev => !prev)}
            >
              <MaterialIcons name="more-vert" size={24} color={colors.text} />
            </TouchableOpacity>
          );
        }
        return null;
      },
    });
  }, [setScreenOptions, t, getFilterTitle, sortedItems.length, showFilterMenu, colors.text]);

  /**
   * Delete an item (move to trash).
   * Non-blocking: saves locally and syncs in background via ServerSyncIndicator.
   */
  const onItemDelete = useCallback(async (item: ItemRef): Promise<void> => {
    await executeVaultMutation(async () => {
      await dbContext.sqliteClient!.items.trash(item);
    });

    // Reload items to reflect the deletion
    await loadItems();
  }, [dbContext.sqliteClient, executeVaultMutation, loadItems]);

  /**
   * Duplicate an item including all fields except passkeys and field history.
   * Non-blocking: saves locally and syncs in background via ServerSyncIndicator.
   */
  const onItemDuplicate = useCallback(async (item: ItemRef): Promise<void> => {
    let duplicate: ItemRef | null = null;
    await executeVaultMutation(async () => {
      duplicate = await dbContext.sqliteClient!.items.duplicate(item);
    });

    // Reload items to show the new duplicate
    await loadItems();

    // Scroll to and briefly highlight the new duplicate so it's clear where it landed
    const created = duplicate as ItemRef | null;
    setHighlightedItemKey(created ? scopedKey(created.ManifestId, created.Id) : null);
  }, [dbContext.sqliteClient, executeVaultMutation, loadItems]);

  const { startMove, movePickerElement } = useItemMove({ folders, personalManifestId, onMoved: loadItems });

  /**
   * Move an item to a folder picked from its context menu.
   */
  const onItemMove = useCallback((item: DisplayItem): void => {
    startMove([toSelectedItem(item)], item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null);
  }, [startMove]);

  const scrollSelected = useScrollSelectedIntoFlatList(flatListRef, { rows: sortedItems, isLoaded: hasLoadedItems && !isLoadingItems, rowHref: itemRoute, rowKey: selectedItemKey });
  const { scrollToIndex } = scrollSelected;

  /**
   * Scroll the highlighted item (a freshly created duplicate) into view once it's
   * rendered, then clear the highlight after a short moment.
   */
  useEffect(() => {
    if (!highlightedItemKey) {
      return;
    }

    const index = sortedItems.findIndex(itm => scopedKey(itm.ManifestId, itm.Id) === highlightedItemKey);
    if (index >= 0) {
      scrollToIndex(index, true);
    }

    const timer = setTimeout(() => setHighlightedItemKey(null), 2000);
    return (): void => clearTimeout(timer);
  }, [highlightedItemKey, sortedItems, scrollToIndex]);

  /**
   * Navigate to a folder, preserving the active type/feature filter so the folder view
   * shows the same subset of items reflected in the folder's badge count.
   */
  const handleFolderClick = useCallback((folder: FolderRef, name?: string) => {
    navigate(() => {
      router.push(folderRoute(folder, filterType, name));
    });
  }, [router, navigate, filterType]);

  /**
   * Close an unanswered invitation, reloading as it may be withdrawn or answered elsewhere by now.
   */
  const closeInvitation = (): void => {
    setOpenInvitationId(null);
    void shared.reload();
  };

  /**
   * Finish an answered invitation: an accepted one is synced in and opened.
   * @param invitationId - the invitation.
   * @param manifestId - the shared folder it was for.
   * @param accepted - whether it was accepted.
   */
  const finishInvitation = useCallback(async (invitationId: string, manifestId: string, accepted: boolean): Promise<void> => {
    setOpenInvitationId(null);
    if (accepted) {
      await syncVault();
      await loadItems();
      const folderId = manifestId.toLowerCase();
      handleFolderClick({ Id: folderId, ManifestId: folderId });
      toast.success(t('sharing.invitationAccepted', { folder: shared.invitationNames[invitationId] ?? t('sharing.sharedFolder') }));
    }
    await shared.reload();
  }, [syncVault, loadItems, handleFolderClick, shared, t]);

  /**
   * Create a new folder.
   */
  const handleCreateFolder = useCallback(async (folderName: string) => {
    let createdId: string | null = null;
    await executeVaultMutation(async () => {
      createdId = await dbContext.sqliteClient!.folders.create(folderName, null);
    });
    await loadItems();
    setNewFolderId(createdId);
    setTimeout(() => setNewFolderId(current => current === createdId ? null : current), 5000);
  }, [dbContext.sqliteClient, executeVaultMutation, loadItems]);

  /**
   * The add item screen's params from the search query: itemUrl for a URL, itemName otherwise.
   */
  const addItemParams = useMemo((): { itemUrl?: string; itemName?: string } => {
    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) {
      return {};
    }
    return /^https?:\/\//i.test(trimmedQuery) ? { itemUrl: trimmedQuery } : { itemName: trimmedQuery };
  }, [searchQuery]);

  /**
   * Handle item type selection from the FAB menu - navigate to the add item screen.
   */
  const handleAddItem = useCallback((itemType: ItemType) => {
    navigate(() => {
      router.push({ pathname: '/(tabs)/items/add', params: { ...addItemParams, itemType } });
      HapticsUtility.impact();
    });
  }, [router, addItemParams, navigate]);

  /**
   * Open the list of all item types.
   */
  const handleShowAllTypes = useCallback(() => setIsTypePickerOpen(true), []);

  const styles = StyleSheet.create({
    container: {
      paddingHorizontal: 0,
    },
    stepContainer: {
      flex: 1,
      gap: 8,
    },
    contentContainer: {
      paddingBottom: Platform.OS === 'ios' ? insets.bottom + 16 : 10,
      paddingHorizontal: 14,
      paddingTop: Platform.OS === 'ios' ? headerHeight + 12 : 8,
    },
    // Header row styles
    headerRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    // Filter button styles
    filterButton: {
      alignItems: 'center',
      flexDirection: 'row',
      flex: 1,
      gap: 8,
    },
    sortButton: {
      padding: 8,
    },
    filterButtonText: {
      ...TAB_TITLE_TEXT_STYLE,
      color: colors.text,
    },
    filterCount: {
      color: colors.textMuted,
      fontSize: 20,
      lineHeight: 28,
    },
    // Folder pills styles
    folderPillsContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 16,
    },
    newFolderButton: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderColor: colors.accentBorder,
      borderRadius: 20,
      borderStyle: 'dashed',
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    newFolderButtonText: {
      color: colors.textMuted,
      fontSize: 14,
    },
    invitationPill: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderColor: colors.primary,
      borderRadius: 20,
      borderStyle: 'dashed',
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    invitationPillLabel: {
      backgroundColor: colors.primary,
      borderRadius: 999,
      color: colors.primarySurfaceText,
      fontSize: 12,
      fontWeight: '500',
      overflow: 'hidden',
      paddingHorizontal: 6,
      paddingVertical: 1,
    },
    invitationPillName: {
      color: colors.text,
      fontSize: 14,
      maxWidth: 120,
    },
    // Search styles
    searchContainer: {
      marginBottom: 16,
      marginTop: 12,
    },
    // Empty state styles
    emptyContainer: {
      alignItems: 'center',
      marginTop: 24,
    },
    typeEmptyContainer: {
      marginTop: 0,
    },
    emptyText: {
      color: colors.textMuted,
      fontSize: 16,
      opacity: 0.7,
      textAlign: 'center',
    },
    clearButtonsContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'center',
      marginTop: 16,
    },
    clearSearchButton: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    clearSearchButtonText: {
      color: colors.text,
      fontSize: 14,
    },
    clearFilterButton: {
      alignItems: 'center',
      backgroundColor: colors.primary + '20',
      borderRadius: 8,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    clearFilterButtonText: {
      color: colors.primary,
      fontSize: 14,
    },
    // Footer clear buttons styles (at bottom of list)
    footerClearContainer: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      justifyContent: 'center',
      marginTop: 16,
      paddingTop: 16,
    },
  });

  /* Shared folders that cannot be opened, and invitations until they are answered; also shown when the folders are hidden. */
  const sharingPills = shared.unavailable.length + shared.invitations.length > 0 && (
    <>
      <UnavailableFolders shared={shared} />
      {shared.invitations.map(invitation => (
        <TouchableOpacity key={invitation.id} style={styles.invitationPill} onPress={() => setOpenInvitationId(invitation.id)} activeOpacity={0.7}>
          <MaterialIcons name="mail-outline" size={16} color={colors.text} />
          <Text style={styles.invitationPillName} numberOfLines={1} ellipsizeMode="tail">{shared.invitationNames[invitation.id] ?? t('sharing.sharedFolder')}</Text>
          <Text style={styles.invitationPillLabel}>{t('common.invitation')}</Text>
        </TouchableOpacity>
      ))}
    </>
  );

  /**
   * Render the list header with filter button, folders, and search.
   */
  const renderListHeader = (): React.ReactNode => {
    return (
      <ThemedView>
        {/* Large header with logo (iOS only) */}
        {Platform.OS === 'ios' && (
          <View style={styles.headerRow}>
            <TouchableOpacity
              style={styles.filterButton}
              onPress={() => setShowFilterMenu(!showFilterMenu)}
            >
              <Logo width={40} height={40} />
              <ThemedText style={styles.filterButtonText}>
                {getFilterTitle()}
              </ThemedText>
              <ThemedText style={styles.filterCount}>
                ({sortedItems.length})
              </ThemedText>
              <MaterialIcons
                name={showFilterMenu ? "keyboard-arrow-up" : "keyboard-arrow-down"}
                size={28}
                color={colors.text}
              />
            </TouchableOpacity>
            {/* List menu button */}
            <TouchableOpacity
              style={styles.sortButton}
              onPress={() => setShowSortMenu(!showSortMenu)}
              accessibilityLabel={t('common.moreOptions')}
            >
              <MaterialIcons
                name="more-horiz"
                size={24}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
        )}

        {/* Search input */}
        <SearchField style={styles.searchContainer} placeholder={t('items.searchPlaceholder')} value={searchQuery} onChangeText={setSearchQuery} testID="search-input" clearTestID="clear-search-button" />

        {!searchQuery && !showFolderItems && sharingPills && <View style={styles.folderPillsContainer}>{sharingPills}</View>}

        {/* Folder pills (shown below search when not searching and showing folder items) */}
        {!searchQuery && showFolderItems && (
          <View style={styles.folderPillsContainer}>
            {foldersWithCounts.map((folder) => (
              <FolderPill
                key={scopedKey(folder.manifestId, folder.id)}
                folder={folder}
                onPress={() => handleFolderClick({ Id: folder.id, ManifestId: folder.manifestId }, folder.name)}
                menuActions={folderActions.menuActions({ Id: folder.id, ManifestId: folder.manifestId })}
                isHighlighted={folder.id === newFolderId}
              />
            ))}
            {sharingPills}
            <TouchableOpacity
              style={styles.newFolderButton}
              onPress={() => setShowFolderModal(true)}
            >
              <MaterialIcons name="create-new-folder" size={16} color={colors.textMuted} />
              <Text style={styles.newFolderButtonText}>{t('items.folders.newFolder')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </ThemedView>
    );
  };

  /**
   * Render empty state.
   */
  const renderEmptyComponent = (): React.ReactNode => {
    if (isLoadingItems) {
      return null;
    }

    /**
     * Determine the appropriate message based on search and filter state.
     */
    const getMessage = (): string => {
      // Both search and filter active
      if (searchQuery && filterType !== ItemFilter.All) {
        return t('items.noMatchingItemsWithFilter', { filter: getFilterTitle(), search: searchQuery });
      }
      // Only search active
      if (searchQuery) {
        return t('items.noMatchingItemsSearch', { search: searchQuery });
      }
      // Only filter active (no search)
      if (filterType !== ItemFilter.All) {
        return t('items.noMatchingItems');
      }
      // All items are in folders - show helpful message
      if (hasItemsInFoldersOnly) {
        return t('items.allItemsInFolders');
      }
      // No search, no filter - truly empty vault
      return t('items.noItemsFound');
    };

    const showClearButtons = searchQuery || filterType !== ItemFilter.All;
    // An empty vault points to the import from another app on this device, where the system offers it.
    const showDeviceImport = isCredentialExchangeAvailable && !showClearButtons && !hasItemsInFoldersOnly;
    // The type's create row sits where the first item would, without the message's top margin.
    const showTypeEmptyState = isItemTypeFilter(filterType) && !searchQuery;

    return (
      <View style={[styles.emptyContainer, showTypeEmptyState && styles.typeEmptyContainer]}>
        {showTypeEmptyState ? (
          <ItemTypeEmptyState itemType={filterType} onCreate={() => handleAddItem(filterType)} />
        ) : (
          <Text style={styles.emptyText}>{getMessage()}</Text>
        )}

        {/* Clear search/filter buttons */}
        {showClearButtons && (
          <View style={styles.clearButtonsContainer}>
            {searchQuery && (
              <TouchableOpacity
                style={styles.clearSearchButton}
                onPress={() => setSearchQuery('')}
              >
                <MaterialIcons name="close" size={16} color={colors.text} />
                <Text style={styles.clearSearchButtonText}>{t('items.clearSearch')}</Text>
              </TouchableOpacity>
            )}
            {filterType !== ItemFilter.All && (
              <TouchableOpacity
                style={styles.clearFilterButton}
                onPress={() => setFilterType(ItemFilter.All)}
              >
                <MaterialIcons name="close" size={16} color={colors.primary} />
                <Text style={styles.clearFilterButtonText}>{t('items.clearFilter')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {showDeviceImport && (
          <View style={styles.clearButtonsContainer}>
            <TouchableOpacity
              style={styles.clearFilterButton}
              onPress={importFromOtherApp}
              testID="empty-vault-device-import"
            >
              {/* The glyph of the same import in Settings > Import/Export. */}
              <Ionicons name="phone-portrait-outline" size={16} color={colors.primary} />
              <Text style={styles.clearFilterButtonText}>{t('settings.credentialExchange.importTitle')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  /**
   * Render list footer with clear filter/search buttons.
   * Only shown when there are items and a filter or search is active.
   */
  const renderListFooter = (): React.ReactNode => {
    // Don't show footer if loading, no items, or no active filter/search
    if (isLoadingItems || sortedItems.length === 0 || (filterType === ItemFilter.All && !searchQuery)) {
      return null;
    }

    return (
      <View style={styles.footerClearContainer}>
        {searchQuery && (
          <TouchableOpacity
            style={styles.clearSearchButton}
            onPress={() => setSearchQuery('')}
          >
            <MaterialIcons name="close" size={16} color={colors.text} />
            <Text style={styles.clearSearchButtonText}>{t('items.clearSearch')}</Text>
          </TouchableOpacity>
        )}
        {filterType !== ItemFilter.All && (
          <TouchableOpacity
            style={styles.clearFilterButton}
            onPress={() => setFilterType(ItemFilter.All)}
          >
            <MaterialIcons name="close" size={16} color={colors.primary} />
            <Text style={styles.clearFilterButtonText}>{t('items.clearFilter')}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <ThemedContainer style={styles.container} testID="items-screen">
      <CollapsibleHeader
        title={getFilterTitle()}
        scroll={headerScroll}
        showNavigationHeader={true}
        alwaysVisible={true}
      />
      <ThemedView style={styles.stepContainer}>
        {/* Item list */}
        <Animated.FlatList
          ref={flatListRef}
          key={scrollSelected.listKey}
          testID="items-list"
          data={isLoadingItems ? Array(4).fill(null) : sortedItems}
          keyExtractor={(itm, index) => itm ? scopedKey(itm.ManifestId, itm.Id) : `skeleton-${index}`}
          keyboardShouldPersistTaps='handled'
          keyboardDismissMode='on-drag'
          onScroll={onHeaderScroll}
          scrollEventThrottle={16}
          style={railSideBleed.style}
          contentContainerStyle={[styles.contentContainer, railSideBleed.contentContainerStyle, selection.isActive && { paddingBottom: (Platform.OS === 'ios' ? insets.bottom + 16 : 10) + SELECTION_BAR_SPACE }]}
          {...scrollSelected.listProps}
          maxToRenderPerBatch={14}
          windowSize={7}
          removeClippedSubviews={false}
          ListHeaderComponent={<View onLayout={scrollSelected.onListHeaderLayout}>{renderListHeader()}</View>}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
              tintColor={colors.refreshControlTint}
              progressViewOffset={Platform.OS === 'ios' ? insets.top : undefined}
            />
          }
          renderItem={({ item: itm, index }) =>
            isLoadingItems ? (
              <SkeletonLoader count={1} height={60} parts={2} />
            ) : (
              <>
                <ItemRecencyGroupHeader group={groupStarts?.[index]} isFirst={index === 0} />
                <ItemCard
                  item={itm}
                  onItemDelete={onItemDelete}
                  onItemDuplicate={onItemDuplicate}
                  onItemMove={onItemMove}
                  showFolderPath={!!searchQuery}
                  isHighlighted={scopedKey(itm.ManifestId, itm.Id) === highlightedItemKey}
                  selectionMode={selection.isActive}
                  isSelected={selection.isSelected(itm)}
                  onToggleSelect={toggleItem}
                  onSelectFromMenu={selectFromMenu}
                />
              </>
            )
          }
          ListEmptyComponent={renderEmptyComponent() as React.ReactElement}
          ListFooterComponent={renderListFooter() as React.ReactElement}
        />
      </ThemedView>

      {/* FAB with item type menu; the selection bar takes its place while selecting */}
      {selection.isActive ? (
        <ItemSelectionBar
          selection={selection.selection}
          visibleCount={sortedItems.length}
          folders={folders}
          personalManifestId={personalManifestId}
          currentFolder={null}
          onSelectAll={selection.selectAll}
          onClose={exitSelection}
          onDone={async () => {
            // Reload first, so the selected rows stay marked until the list changes, in one step.
            await loadItems();
            exitSelection();
          }}
        />
      ) : (
        <AddItemFab onSelectType={handleAddItem} onShowAllTypes={handleShowAllTypes} testID="add-item-button" />
      )}

      {/* Filter menu overlay */}
      <ItemFilterMenu
        visible={showFilterMenu}
        activeFilter={filterType}
        counts={filterCounts}
        recentlyDeletedCount={recentlyDeletedCount}
        onClose={() => setShowFilterMenu(false)}
        onSelectFilter={(filter) => setFilterType(filter)}
        onSelectRecentlyDeleted={() => router.push('/(tabs)/items/deleted')}
      />

      {/* List menu overlay: selection mode and sort order */}
      <ListMenu
        visible={showSortMenu}
        onStartSelection={sortedItems.length > 0 && !selection.isActive ? enterSelection : undefined}
        showFolders={{ isOn: showFolderItems, onToggle: toggleShowFolders }}
        sortOrder={sortOrder}
        onSelect={async (order: CredentialSortOrder) => {
          setSortOrder(order);
          // Save to settings and trigger vault sync
          await executeVaultMutation(async () => {
            await dbContext.sqliteClient?.settings.setCredentialsSortOrder(order);
          });
        }}
        onClose={() => setShowSortMenu(false)}
      />

      {/* Folder picker of the item context menu's Move */}
      {movePickerElement}

      <ItemTypePickerSheet isOpen={isTypePickerOpen} onClose={() => setIsTypePickerOpen(false)} addParams={addItemParams} />

      {/* Create folder modal */}
      <FolderModal
        isOpen={showFolderModal}
        onClose={() => setShowFolderModal(false)}
        onSave={handleCreateFolder}
        mode="create"
      />

      {folderActions.folderDialogs}

      {((): React.ReactNode => {
        const invitation = shared.invitations.find(candidate => candidate.id === openInvitationId) ?? null;
        return (
          <SharedFolderInvitationModal
            invitation={invitation}
            folderName={invitation ? shared.invitationNames[invitation.id] ?? t('sharing.sharedFolder') : ''}
            onDone={accepted => (invitation ? finishInvitation(invitation.id, invitation.manifestId, accepted) : Promise.resolve())}
            onClose={closeInvitation}
          />
        );
      })()}
    </ThemedContainer>
  );
}

/**
 * The vault tab's root route: the items list, or the empty detail pane of a two-pane layout, where the layout renders the list.
 */
export default function ItemsRoute(): React.ReactNode {
  const { t } = useTranslation();
  return <TwoPaneRoot placeholderIcon="archive" placeholderMessage={t('common.selectItemMessage')}><ItemsScreen /></TwoPaneRoot>;
}
