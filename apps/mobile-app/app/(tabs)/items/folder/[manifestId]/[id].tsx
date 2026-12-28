import { isSameItem, scopedKey, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { selectedItemKey, toSelectedItem } from '@aliasvault/client/items/BulkItemActions';
import { canHaveSubfolders, compareFolderNames, getDescendantFolderIds, getRecursiveItemCount, isItemInFolder, isSharedFolder } from '@aliasvault/client/items/FolderUtils';
import { ItemFilter, applySearchFilter, applyTypeFilter, isItemTypeFilter, parseItemFilterType, type ItemFilterType } from '@aliasvault/client/items/ItemFilters';
import { ITEM_SORT_FIELDS, nextSortOrder, sortItems, sortOrderParts } from '@aliasvault/client/items/ItemSort';
import { ITEM_TYPES, itemTypeTitleKey } from '@aliasvault/client/items/ItemTypeRegistry';
import { folderPermissions } from '@aliasvault/client/sharing/FolderPermissions';
import { multiManifestRendering } from '@aliasvault/client/sharing/MultiManifestRendering';
import { peopleCount } from '@aliasvault/client/sharing/SharingView';
import { type ItemType } from '@aliasvault/models/vault';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Stack } from 'expo-router';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Platform, View, Text, TouchableOpacity, RefreshControl, FlatList } from 'react-native';
import { toast } from 'sonner-native';

import type { DisplayItem } from '@/utils/DisplayItem';
import emitter from '@/utils/EventEmitter';
import { folderRoute } from '@/utils/FolderRoute';
import { HapticsUtility } from '@/utils/HapticsUtility';
import { itemRoute } from '@/utils/ItemRoute';

import { useHeaderInset } from '@/hooks/layout/useHeaderInset';
import { useLayoutChangeCache } from '@/hooks/layout/useLayoutChangeCache';
import { usePaneRouter } from '@/hooks/layout/usePaneRouter';
import { usePaneHeaderViews } from '@/hooks/layout/usePaneStack';
import { useScrollSelectedIntoFlatList } from '@/hooks/layout/useScrollSelectedIntoView';
import { useIsStackRoute, useSetScreenOptions } from '@/hooks/layout/useTwoPane';
import { useColors } from '@/hooks/useColorScheme';
import { folderShareLabel, useFolderActions } from '@/hooks/useFolderActions';
import { useItemMove } from '@/hooks/useItemMove';
import { useItemSort, useRecencyGroupStarts } from '@/hooks/useItemSort';
import { useListSelection } from '@/hooks/useListSelection';
import { useNavigationDebounce } from '@/hooks/useNavigationDebounce';
import { usePersonalManifestId } from '@/hooks/usePersonalManifestId';
import { useScreenParams } from '@/hooks/useScreenParams';
import { useSharedFolders } from '@/hooks/useSharedFolders';
import { useVaultMutate } from '@/hooks/useVaultMutate';
import { useVaultRefresh } from '@/hooks/useVaultRefresh';

import { DropdownMenu } from '@/components/common/DropdownMenu';
import { ListMenu, type ListMenuAction } from '@/components/common/ListMenu';
import { SELECTION_BAR_SPACE } from '@/components/common/SelectionBar';
import { FolderBreadcrumb } from '@/components/folders/FolderBreadcrumb';
import { FolderModal } from '@/components/folders/FolderModal';
import { FolderPill } from '@/components/folders/FolderPill';
import { AddItemFab } from '@/components/items/AddItemFab';
import { ItemCard } from '@/components/items/ItemCard';
import { ItemRecencyGroupHeader } from '@/components/items/ItemRecencyGroupHeader';
import { ItemSelectionBar } from '@/components/items/ItemSelectionBar';
import { ItemTypeEmptyState } from '@/components/items/ItemTypeEmptyState';
import { itemTypeIosImage } from '@/components/items/ItemTypeOptions';
import { ItemTypePickerSheet } from '@/components/items/ItemTypePickerSheet';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { ScreenToolbar } from '@/components/ui/ScreenToolbar';
import { SearchField } from '@/components/ui/SearchField';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { UiIcon } from '@/components/ui/UiIcon';
import { useApp } from '@/context/AppContext';
import { useDb } from '@/context/DbContext';
import { LocalPreferencesService } from '@/services/LocalPreferencesService';

import type { FolderWithCount } from '@/components/folders/FolderPill';
import type { ItemSummary } from '@aliasvault/client/database/mappers/ItemMapper';
import type { Folder, FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { CredentialSortOrder } from '@aliasvault/client/database/repositories/SettingsRepository';

/**
 * Folder view screen - displays items within a specific folder.
 * Simplified view with search scoped to this folder only.
 */
export default function FolderViewScreen(): React.ReactNode {
  const { id: folderId, manifestId, filter: filterParam, name: nameParam } = useScreenParams<{ manifestId: string; id: string; filter?: string; name?: string }>();
  const folderRef = useMemo((): FolderRef => ({ Id: folderId, ManifestId: manifestId }), [folderId, manifestId]);
  const colors = useColors();
  const { t } = useTranslation();
  const isStackRoute = useIsStackRoute();
  const setScreenOptions = useSetScreenOptions();
  // On the iPhone Duo rail the filter and list menus move into the rail, so the content skips its own heading row.
  const hasRail = useVerticalBarEdgeIOS() !== null && isStackRoute;
  const router = usePaneRouter();
  const navigate = useNavigationDebounce();
  const flatListRef = useRef<FlatList<DisplayItem | null>>(null);

  const { cached, save: saveLoaded } = useLayoutChangeCache<{ items: DisplayItem[]; summaries: ItemSummary[]; folders: Folder[]; folder: Folder | null; sortOrder: CredentialSortOrder }>(`folder/${manifestId}/${folderId}`);
  // The items of this folder and its subfolders.
  const [itemsList, setItemsList] = useState<DisplayItem[]>(cached?.items ?? []);
  const [itemSummaries, setItemSummaries] = useState<ItemSummary[]>(cached?.summaries ?? []);
  const [folder, setFolder] = useState<Folder | null>(cached?.folder ?? null);
  const [canCreateSubfolder, setCanCreateSubfolder] = useState(() => cached !== undefined && canHaveSubfolders(folderRef, cached.folders));
  const [allFolders, setAllFolders] = useState<Folder[]>(cached?.folders ?? []);
  const personalManifestId = usePersonalManifestId();
  const [isLoadingItems, setIsLoadingItems] = useState(cached === undefined);
  const { executeVaultMutation } = useVaultMutate();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<ItemFilterType>(() => parseItemFilterType(filterParam));
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const { sortOrder, setSortOrder, showSortMenu, setShowSortMenu, toggleSortMenu } = useItemSort(cached?.sortOrder);
  const [highlightedItemKey, setHighlightedItemKey] = useState<string | null>(null);
  const [showCreateSubfolderModal, setShowCreateSubfolderModal] = useState(false);
  const [newFolderId, setNewFolderId] = useState<string | null>(null);
  const [isTypePickerOpen, setIsTypePickerOpen] = useState(false);
  const shared = useSharedFolders();

  const authContext = useApp();
  const dbContext = useDb();

  const isAuthenticated = authContext.isLoggedIn;
  const isDatabaseAvailable = dbContext.dbAvailable;

  /**
   * Get the title based on the active filter.
   * Shows "Items" for the All filter since folder name is already in the navigation header.
   */
  const getFilterTitle = useCallback((): string => {
    switch (filterType) {
      case ItemFilter.Passkeys:
        return t('common.passkeys');
      case ItemFilter.Attachments:
        return t('common.attachments');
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

  const isSearching = searchQuery !== '';

  /**
   * Items filtered by type, in the sort order, before the search: this folder's own items, or while searching those of its subfolders too.
   */
  const viewItems = useMemo(() => {
    const folderScoped = isSearching ? itemsList : itemsList.filter(item => isItemInFolder(item, folderRef));
    return sortItems(applyTypeFilter(folderScoped, filterType), sortOrder);
  }, [itemsList, isSearching, folderRef, filterType, sortOrder]);

  /**
   * The listed items: the view items, or while searching the matches by relevance (equal matches in the sort order).
   */
  const sortedItems = useMemo(() => applySearchFilter(viewItems, searchQuery), [viewItems, searchQuery]);
  const groupStarts = useRecencyGroupStarts(sortedItems, sortOrder, isSearching);
  const sortParts = sortOrderParts(sortOrder);
  const sortArrowSymbol = sortParts.direction === 'asc' ? 'arrow.up' : 'arrow.down';

  const selection = useListSelection(sortedItems, toSelectedItem, selectedItemKey);
  const { exit: exitSelection, toggle: toggleSelected, enter: enterSelection } = selection;

  /**
   * Toggle one row from a tap or long-press.
   */
  const toggleItem = useCallback((entry: DisplayItem): void => toggleSelected(entry, false), [toggleSelected]);

  /**
   * Start selection mode with one row selected, from its context menu.
   */
  const selectFromMenu = useCallback((entry: DisplayItem): void => enterSelection(entry), [enterSelection]);

  // Exit selection mode when the list changes.
  useEffect(() => {
    exitSelection();
  }, [folderRef, searchQuery, filterType, exitSelection]);

  /**
   * Direct subfolders of the current folder, with item counts that respect the active
   * type/feature filter so each badge matches what the user will see when opening the folder.
   */
  const subfolders = useMemo((): FolderWithCount[] => {
    if (allFolders.length === 0) {
      return [];
    }

    const itemsForCount = applyTypeFilter(itemSummaries, filterType);

    const childFolders = allFolders.filter((f: Folder) => f.ParentFolderId === folderRef.Id && f.ManifestId === folderRef.ManifestId);
    return childFolders.map((f) => ({
      id: f.Id,
      manifestId: f.ManifestId,
      name: f.Name,
      itemCount: getRecursiveItemCount(f, itemsForCount, allFolders),
      isShared: isSharedFolder(f, personalManifestId),
    })).sort((a, b) => compareFolderNames(a.name, b.name));
  }, [folderRef, allFolders, itemSummaries, filterType, personalManifestId]);

  /**
   * Load items in this folder, subfolders, and folder details.
   */
  const loadItems = useCallback(async (): Promise<void> => {
    try {
      const [directItems, summaries, folders, savedSortOrder] = await Promise.all([
        dbContext.sqliteClient!.items.getByFolder(folderRef),
        dbContext.sqliteClient!.items.getAllSummaries(),
        dbContext.sqliteClient!.folders.getAll(),
        dbContext.sqliteClient!.settings.getCredentialsSortOrder()
      ]);
      // The items of the subfolders too, so a search also finds them.
      const subfolderItems = await Promise.all(getDescendantFolderIds(folderRef, folders).map(id => dbContext.sqliteClient!.items.getByFolder({ Id: id, ManifestId: folderRef.ManifestId })));
      const folderItems = [...directItems, ...subfolderItems.flat()];
      setItemsList(folderItems);
      setItemSummaries(summaries);

      // Find this folder
      const currentFolder = folders.find((f: Folder) => f.Id === folderRef.Id && f.ManifestId === folderRef.ManifestId);
      setFolder(currentFolder || null);

      setAllFolders(folders);

      // Calculate if we can create subfolders (check depth)
      setCanCreateSubfolder(canHaveSubfolders(folderRef, folders));

      setSortOrder(savedSortOrder);
      saveLoaded({ items: folderItems, summaries, folders, folder: currentFolder || null, sortOrder: savedSortOrder });
      setIsLoadingItems(false);
    } catch (err) {
      console.error('Error loading folder items:', err);
      toast.error(t('items.errorLoadingItems'), { description: t('common.errors.unknownError') });
      setIsLoadingItems(false);
    }
  }, [dbContext.sqliteClient, folderRef, setIsLoadingItems, setSortOrder, saveLoaded, t]);

  useEffect(() => {
    // Add listener for item changes
    const itemChangedSub = emitter.addListener('itemChanged', async () => {
      await loadItems();
    });
    const itemUsedSub = emitter.addListener('itemUsed', async () => {
      await loadItems();
    });

    return (): void => {
      itemChangedSub.remove();
      itemUsedSub.remove();
    };
  }, [loadItems]);

  const { refreshing, onRefresh } = useVaultRefresh(loadItems, setIsLoadingItems);

  useEffect(() => {
    if (!isAuthenticated || !isDatabaseAvailable) {
      return;
    }

    // With cached data the list is already shown and only refreshes.
    if (cached === undefined) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing loading state with async data fetch on auth/db readiness
      setIsLoadingItems(true);
    }
    loadItems();
  }, [isAuthenticated, isDatabaseAvailable, loadItems, setIsLoadingItems, cached]);

  const permissions = folder ? folderPermissions(folder, shared) : null;
  /** How many people are in a shared folder or invited to it; undefined for a personal folder. */
  const sharedCount = permissions?.shared ? peopleCount(permissions.shared) : undefined;
  const shareLabel = folderShareLabel(permissions?.shared, t);
  /** Only a shared folder has its people in the header; for a personal folder sharing is in the menu. */
  const showsPeopleButton = sharedCount !== undefined && !!permissions?.canShare;
  const hasFolderActions = !!folder && !!((permissions?.canShare && !showsPeopleButton) || permissions?.canEdit || permissions?.canDelete);

  /**
   * Follow the open folder to where it is now, or leave the screen once it is gone.
   */
  const handleFolderMoved = useCallback((from: Folder, to: FolderRef | null): void => {
    if (!isSameItem(from, folderRef)) {
      return;
    }
    if (to) {
      router.setParams({ manifestId: to.ManifestId, id: to.Id });
    } else if (multiManifestRendering.isVirtualFolder(from)) {
      router.dismissTo('/(tabs)/items');
    } else {
      router.back();
    }
  }, [folderRef, router]);

  const { openPeople, edit: editFolder, remove: deleteFolder, menuActions, folderDialogs } = useFolderActions({ folders: allFolders, items: itemSummaries, shared, onMoved: handleFolderMoved });

  /**
   * Set up the header.
   */
  useEffect(() => {
    setScreenOptions({
      title: folder?.Name || nameParam || t('items.folders.folder'),
      ...(Platform.OS === 'android' && {
        /**
         * Header right buttons: the people of a shared folder, and the overflow menu.
         */
        headerRight: (): React.ReactNode => (
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {folder && showsPeopleButton && (
              <RobustPressable onPress={() => openPeople(folder)} style={{ alignItems: 'center', flexDirection: 'row', gap: 4, padding: 8 }} accessibilityLabel={shareLabel}>
                <MaterialIcons name="people" size={24} color={colors.text} />
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{sharedCount}</Text>
              </RobustPressable>
            )}
            <RobustPressable onPress={toggleSortMenu} style={{ padding: 8 }} accessibilityLabel={t('common.moreOptions')}>
              <MaterialIcons name="more-vert" size={24} color={colors.text} />
            </RobustPressable>
          </View>
        ),
      }),
    });
  }, [setScreenOptions, folder, nameParam, showsPeopleButton, sharedCount, shareLabel, openPeople, toggleSortMenu, colors.text, t]);

  // The header title comes from the name param until the folder has loaded: keep the param at the loaded name, also after a rename.
  useEffect(() => {
    if (folder && folder.Name !== nameParam) {
      router.setParams({ name: folder.Name });
    }
  }, [folder, nameParam, router]);

  /** The people of a shared folder with their count, for the iOS headers that take a custom view. */
  const peopleButton = useMemo((): React.ReactElement | null => folder && showsPeopleButton ? (
    <RobustPressable onPress={() => openPeople(folder)} style={{ alignItems: 'center', flexDirection: 'row', gap: 4, height: 36, paddingHorizontal: 8 }} accessibilityLabel={shareLabel}>
      <SymbolView name="person.2" size={24} tintColor={colors.text} />
      <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>{sharedCount}</Text>
    </RobustPressable>
  ) : null, [folder, showsPeopleButton, openPeople, shareLabel, sharedCount, colors.text]);

  // The pane stack header has no toolbar, so it carries the people and list menu buttons.
  usePaneHeaderViews(useMemo(() => ({
    right: (
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
        {peopleButton}
        <RobustPressable onPress={toggleSortMenu} style={{ padding: 6 }} accessibilityLabel={t('common.moreOptions')}>
          <MaterialIcons name="more-horiz" size={24} color={colors.text} />
        </RobustPressable>
      </View>
    ),
  }), [peopleButton, toggleSortMenu, colors.text, t]));

  /**
   * The folder actions in the list menu, on Android and without a route header; elsewhere iOS shows them in the toolbar.
   */
  const folderMenuActions = useMemo((): ListMenuAction[] => {
    if (Platform.OS !== 'android' && isStackRoute) {
      return [];
    }
    const actions: ListMenuAction[] = [];
    if (folder && permissions?.canShare && !showsPeopleButton) {
      actions.push({
        label: shareLabel,
        icon: 'people',
        /**
         * Open the people sheet of the folder.
         */
        onPress: () => openPeople(folder),
      });
    }
    if (folder && permissions?.canEdit) {
      actions.push({
        label: t('common.edit'),
        icon: 'edit',
        /**
         * Open the edit folder modal.
         */
        onPress: () => editFolder(folder),
      });
    }
    if (folder && permissions?.canDelete) {
      actions.push({
        label: t('common.delete'),
        icon: 'delete',
        destructive: true,
        /**
         * Delete the folder.
         */
        onPress: () => deleteFolder(folder),
      });
    }
    return actions;
  }, [isStackRoute, folder, permissions?.canShare, permissions?.canEdit, permissions?.canDelete, showsPeopleButton, shareLabel, openPeople, editFolder, deleteFolder, t]);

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

  const { startMove, movePickerElement } = useItemMove({ folders: allFolders, personalManifestId, onMoved: loadItems });

  /**
   * Move an item to a folder picked from its context menu.
   */
  const onItemMove = useCallback((item: DisplayItem): void => {
    startMove([toSelectedItem(item)], item.FolderId ? { Id: item.FolderId, ManifestId: item.ManifestId } : null);
  }, [startMove]);

  const scrollSelected = useScrollSelectedIntoFlatList(flatListRef, { rows: sortedItems, isLoaded: !isLoadingItems, rowHref: itemRoute, rowKey: selectedItemKey });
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
   * Handle item type selection from the FAB menu.
   */
  const handleAddItem = useCallback((itemType: ItemType) => {
    navigate(() => {
      router.push({ pathname: '/(tabs)/items/add', params: { folderId: folderRef.Id, folderManifestId: folderRef.ManifestId, itemType } });
      HapticsUtility.impact();
    });
  }, [folderRef, router, navigate]);

  /**
   * Open the list of all item types, for an item in this folder.
   */
  const handleShowAllTypes = useCallback(() => setIsTypePickerOpen(true), []);

  /**
   * Handle subfolder click.
   */
  const handleSubfolderClick = useCallback((subfolder: FolderRef, name?: string) => {
    navigate(() => {
      router.push(folderRoute(subfolder, filterType, name));
    });
  }, [router, navigate, filterType]);

  /**
   * Go back to the item list and run the same search on the whole vault.
   */
  const searchEntireVault = useCallback(async (): Promise<void> => {
    await LocalPreferencesService.setLastSearchQuery(searchQuery);
    emitter.emit('searchVault', searchQuery);
    router.dismissTo('/(tabs)/items');
  }, [searchQuery, router]);

  /**
   * Create a new subfolder.
   */
  const handleCreateSubfolder = useCallback(async (name: string) => {
    let createdId: string | null = null;
    await executeVaultMutation(async () => {
      createdId = await dbContext.sqliteClient!.folders.create(name, folderRef);
    });
    await loadItems();
    setNewFolderId(createdId);
    setTimeout(() => setNewFolderId(current => current === createdId ? null : current), 5000);
    setShowCreateSubfolderModal(false);
  }, [dbContext.sqliteClient, folderRef, executeVaultMutation, loadItems]);

  const paddingTop = 16;
  const paddingBottom = Platform.OS === 'ios' ? 16 : 40;
  const headerInset = useHeaderInset();
  const menuTopOffset = isStackRoute ? headerInset + paddingTop + 44 : headerInset + 4;

  const styles = useMemo(() => StyleSheet.create({
    container: {
      paddingHorizontal: 0,
    },
    contentContainer: {
      paddingBottom: paddingBottom,
      paddingHorizontal: 14,
      paddingTop: paddingTop,
    },
    // Search styles
    searchContainer: {
      marginBottom: 16,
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
    railFilterSummary: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 8,
    },
    filterButtonText: {
      color: colors.text,
      fontSize: 22,
      fontWeight: 'bold',
      lineHeight: 28,
    },
    filterCount: {
      color: colors.textMuted,
      fontSize: 16,
      lineHeight: 22,
    },
    // Filter menu styles
    filterMenuItem: {
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    filterMenuItemWithIcon: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
    },
    filterMenuItemIcon: {
      width: 18,
    },
    filterMenuItemActive: {
      backgroundColor: colors.primary + '20',
    },
    filterMenuItemText: {
      color: colors.text,
      fontSize: 14,
    },
    filterMenuItemTextActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    filterMenuSeparator: {
      backgroundColor: colors.accentBorder,
      height: 1,
      marginVertical: 4,
    },
    // Empty state styles
    emptyText: {
      color: colors.textMuted,
      fontSize: 16,
      marginTop: 24,
      opacity: 0.7,
      textAlign: 'center',
    },
    emptyHint: {
      color: colors.textMuted,
      fontSize: 14,
      marginTop: 8,
      opacity: 0.6,
      textAlign: 'center',
      paddingHorizontal: 32,
    },
    searchEntireVaultContainer: {
      alignItems: 'center',
      marginTop: 16,
    },
    searchEntireVaultButton: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    searchEntireVaultButtonText: {
      color: colors.primary,
      fontSize: 14,
    },
    // Subfolder pills styles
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
  }), [colors, paddingTop, paddingBottom]);

  /**
   * Apply a sort order and save it to the vault settings.
   */
  const changeSortOrder = useCallback(async (order: CredentialSortOrder): Promise<void> => {
    setSortOrder(order);
    await executeVaultMutation(async () => {
      await dbContext.sqliteClient?.settings.setCredentialsSortOrder(order);
    });
  }, [setSortOrder, executeVaultMutation, dbContext.sqliteClient]);

  /**
   * Render the filter menu as an absolute overlay.
   */
  const renderFilterOverlay = (): React.ReactNode => {
    if (!showFilterMenu) {
      return null;
    }

    return (
      <DropdownMenu onClose={() => setShowFilterMenu(false)} top={menuTopOffset}>
        {/* All items filter */}
        <TouchableOpacity
          style={[
            styles.filterMenuItem,
            filterType === ItemFilter.All && styles.filterMenuItemActive
          ]}
          onPress={() => {
            setFilterType(ItemFilter.All);
            setShowFilterMenu(false);
          }}
        >
          <ThemedText style={[
            styles.filterMenuItemText,
            filterType === ItemFilter.All && styles.filterMenuItemTextActive
          ]}>
            {t('items.title')}
          </ThemedText>
        </TouchableOpacity>

        <ThemedView style={styles.filterMenuSeparator} />

        {/* Item type filters */}
        {ITEM_TYPES.map((option) => (
          <TouchableOpacity
            key={option.type}
            style={[
              styles.filterMenuItem,
              styles.filterMenuItemWithIcon,
              filterType === option.type && styles.filterMenuItemActive
            ]}
            onPress={() => {
              setFilterType(option.type);
              setShowFilterMenu(false);
            }}
          >
            <UiIcon
              name={option.icon}
              size={18}
              color={filterType === option.type ? colors.primary : colors.textMuted}
              style={styles.filterMenuItemIcon}
            />
            <ThemedText style={[
              styles.filterMenuItemText,
              filterType === option.type && styles.filterMenuItemTextActive
            ]}>
              {t(option.titleKey)}
            </ThemedText>
          </TouchableOpacity>
        ))}

        <ThemedView style={styles.filterMenuSeparator} />

        {/* Passkeys filter */}
        <TouchableOpacity
          style={[
            styles.filterMenuItem,
            filterType === ItemFilter.Passkeys && styles.filterMenuItemActive
          ]}
          onPress={() => {
            setFilterType(ItemFilter.Passkeys);
            setShowFilterMenu(false);
          }}
        >
          <ThemedText style={[
            styles.filterMenuItemText,
            filterType === ItemFilter.Passkeys && styles.filterMenuItemTextActive
          ]}>
            {t('common.passkeys')}
          </ThemedText>
        </TouchableOpacity>

        {/* Attachments filter */}
        <TouchableOpacity
          style={[
            styles.filterMenuItem,
            filterType === ItemFilter.Attachments && styles.filterMenuItemActive
          ]}
          onPress={() => {
            setFilterType(ItemFilter.Attachments);
            setShowFilterMenu(false);
          }}
        >
          <ThemedText style={[
            styles.filterMenuItemText,
            filterType === ItemFilter.Attachments && styles.filterMenuItemTextActive
          ]}>
            {t('common.attachments')}
          </ThemedText>
        </TouchableOpacity>
      </DropdownMenu>
    );
  };

  /**
   * The list header with subfolders, filter, sort button, and search.
   */
  const listHeader = useMemo((): React.ReactElement => {
    return (
      <ThemedView>
        {/* Folder breadcrumb navigation; on the pane stack a top-level folder skips it, the back button leads there */}
        {(isStackRoute || !!folder?.ParentFolderId) && (
          <FolderBreadcrumb
            folder={folderRef}
            excludeCurrentFolder={true}
            folders={allFolders}
          />
        )}

        {/* Subfolder pills (shown when not searching) */}
        {!searchQuery && subfolders.length > 0 && (
          <View style={styles.folderPillsContainer}>
            {subfolders.map((subfolder) => (
              <FolderPill
                key={scopedKey(subfolder.manifestId, subfolder.id)}
                folder={subfolder}
                onPress={() => handleSubfolderClick({ Id: subfolder.id, ManifestId: subfolder.manifestId }, subfolder.name)}
                menuActions={menuActions({ Id: subfolder.id, ManifestId: subfolder.manifestId })}
                isHighlighted={subfolder.id === newFolderId}
              />
            ))}
            {canCreateSubfolder && (
              <TouchableOpacity
                style={styles.newFolderButton}
                onPress={() => setShowCreateSubfolderModal(true)}
              >
                <MaterialIcons name="create-new-folder" size={16} color={colors.textMuted} />
                <Text style={styles.newFolderButtonText}>{t('items.folders.newFolder')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Create subfolder button (when no subfolders exist) */}
        {!searchQuery && subfolders.length === 0 && canCreateSubfolder && (
          <View style={styles.folderPillsContainer}>
            <TouchableOpacity
              style={styles.newFolderButton}
              onPress={() => setShowCreateSubfolderModal(true)}
            >
              <MaterialIcons name="create-new-folder" size={16} color={colors.textMuted} />
              <Text style={styles.newFolderButtonText}>{t('items.folders.newFolder')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Header row with filter dropdown and sort button; on the Duo rail only the active filter and count */}
        {hasRail ? (
          <ThemedText style={styles.railFilterSummary}>{getFilterTitle()} ({sortedItems.length})</ThemedText>
        ) : (
          <View style={styles.headerRow}>
            {/* Filter button */}
            <TouchableOpacity
              style={styles.filterButton}
              onPress={() => setShowFilterMenu(!showFilterMenu)}
            >
              <ThemedText style={styles.filterButtonText}>
                {getFilterTitle()}
              </ThemedText>
              <ThemedText style={styles.filterCount}>
                ({sortedItems.length})
              </ThemedText>
              <MaterialIcons
                name={showFilterMenu ? "keyboard-arrow-up" : "keyboard-arrow-down"}
                size={24}
                color={colors.text}
              />
            </TouchableOpacity>
            {/* List menu button; Android and the pane stack have it in the header */}
            {Platform.OS === 'ios' && isStackRoute && (
              <TouchableOpacity
                style={styles.sortButton}
                onPress={toggleSortMenu}
                accessibilityLabel={t('common.moreOptions')}
              >
                <MaterialIcons
                  name="more-horiz"
                  size={24}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Search input */}
        <SearchField style={styles.searchContainer} placeholder={t('items.searchPlaceholder')} value={searchQuery} onChangeText={setSearchQuery} />
      </ThemedView>
    );
  }, [folderRef, folder?.ParentFolderId, isStackRoute, allFolders, searchQuery, subfolders, newFolderId, canCreateSubfolder, handleSubfolderClick, menuActions, hasRail, showFilterMenu, sortedItems.length, getFilterTitle, toggleSortMenu, styles, colors, t]);

  /**
   * Render empty state.
   */
  const renderEmptyComponent = (): React.ReactNode => {
    if (isLoadingItems) {
      return null;
    }

    if (!isSearching && isItemTypeFilter(filterType)) {
      return <ItemTypeEmptyState itemType={filterType} onCreate={() => handleAddItem(filterType)} />;
    }

    if (!isSearching) {
      return (
        <View>
          <Text style={styles.emptyHint}>
            {t('items.folders.emptyFolderHint')}
          </Text>
        </View>
      );
    }

    return (
      <View>
        <Text style={styles.emptyText}>
          {filterType !== ItemFilter.All ? t('items.noMatchingItemsWithFilter', { filter: getFilterTitle(), search: searchQuery }) : t('items.noMatchingItemsSearch', { search: searchQuery })}
        </Text>
        {renderSearchEntireVaultButton()}
      </View>
    );
  };

  /**
   * Search entire vault button (instead of current scoped folder).
   */
  const renderSearchEntireVaultButton = (): React.ReactNode => (
    <View style={styles.searchEntireVaultContainer}>
      <TouchableOpacity style={styles.searchEntireVaultButton} onPress={() => void searchEntireVault()} testID="search-entire-vault-button">
        <MaterialIcons name="search" size={16} color={colors.primary} />
        <Text style={styles.searchEntireVaultButtonText}>{t('items.search.searchEntireVault')}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <ThemedContainer style={styles.container}>
      {Platform.OS === 'ios' && (
        <ScreenToolbar placement="right">
          {hasRail && (
            <Stack.Toolbar.Menu icon={filterType === ItemFilter.All ? 'line.3.horizontal.decrease' : 'line.3.horizontal.decrease.circle.fill'} accessibilityLabel={getFilterTitle()}>
              <Stack.Toolbar.Menu inline>
                <Stack.Toolbar.MenuAction isOn={filterType === ItemFilter.All} onPress={() => setFilterType(ItemFilter.All)}>{t('items.title')}</Stack.Toolbar.MenuAction>
              </Stack.Toolbar.Menu>
              <Stack.Toolbar.Menu inline>
                {ITEM_TYPES.map((option) => (
                  <Stack.Toolbar.MenuAction key={option.type} icon={itemTypeIosImage(option)} iconRenderingMode="template" isOn={filterType === option.type} onPress={() => setFilterType(option.type)}>{t(option.titleKey)}</Stack.Toolbar.MenuAction>
                ))}
              </Stack.Toolbar.Menu>
              <Stack.Toolbar.Menu inline>
                <Stack.Toolbar.MenuAction isOn={filterType === ItemFilter.Passkeys} onPress={() => setFilterType(ItemFilter.Passkeys)}>{t('common.passkeys')}</Stack.Toolbar.MenuAction>
                <Stack.Toolbar.MenuAction isOn={filterType === ItemFilter.Attachments} onPress={() => setFilterType(ItemFilter.Attachments)}>{t('common.attachments')}</Stack.Toolbar.MenuAction>
              </Stack.Toolbar.Menu>
            </Stack.Toolbar.Menu>
          )}
          {/* Only native buttons move into the rail, so the count is a badge there; the SF Symbol person.2 is too wide for it. */}
          {folder && showsPeopleButton && hasRail && (
            <Stack.Toolbar.Button icon={{ uri: 'ui-users' }} iconRenderingMode="template" accessibilityLabel={shareLabel} onPress={() => openPeople(folder)}>
              <Stack.Toolbar.Badge style={{ backgroundColor: colors.textMuted, color: colors.background, fontSize: 11, fontWeight: '600' }}>{String(sharedCount)}</Stack.Toolbar.Badge>
            </Stack.Toolbar.Button>
          )}
          {peopleButton && !hasRail && <Stack.Toolbar.View>{peopleButton}</Stack.Toolbar.View>}
          {(hasRail || hasFolderActions) && (
            <Stack.Toolbar.Menu icon="ellipsis" accessibilityLabel={t('common.moreOptions')}>
              {hasRail && sortedItems.length > 0 && !selection.isActive && (
                <Stack.Toolbar.Menu inline>
                  <Stack.Toolbar.MenuAction icon="checkmark.circle" onPress={() => enterSelection()}>{t('common.select')}</Stack.Toolbar.MenuAction>
                </Stack.Toolbar.Menu>
              )}
              {hasRail && (
                <Stack.Toolbar.Menu inline title={t('items.sort.title')}>
                  {ITEM_SORT_FIELDS.map((option) => (
                    <Stack.Toolbar.MenuAction key={option.field} isOn={sortParts.field === option.field} icon={sortParts.field === option.field ? sortArrowSymbol : undefined} onPress={() => void changeSortOrder(nextSortOrder(sortOrder, option.field))}>{t(option.labelKey)}</Stack.Toolbar.MenuAction>
                  ))}
                </Stack.Toolbar.Menu>
              )}
              {folder && hasFolderActions && (
                <Stack.Toolbar.Menu inline>
                  {permissions?.canShare && !showsPeopleButton && <Stack.Toolbar.MenuAction icon="person.2" onPress={() => openPeople(folder)}>{shareLabel}</Stack.Toolbar.MenuAction>}
                  {permissions?.canEdit && <Stack.Toolbar.MenuAction icon="pencil" onPress={() => editFolder(folder)}>{t('common.edit')}</Stack.Toolbar.MenuAction>}
                  {permissions?.canDelete && <Stack.Toolbar.MenuAction icon="trash" destructive onPress={() => deleteFolder(folder)}>{t('common.delete')}</Stack.Toolbar.MenuAction>}
                </Stack.Toolbar.Menu>
              )}
            </Stack.Toolbar.Menu>
          )}
        </ScreenToolbar>
      )}
      {/* Item list */}
      <FlatList
        ref={flatListRef}
        key={scrollSelected.listKey}
        data={isLoadingItems ? Array(4).fill(null) : sortedItems}
        keyExtractor={(itm, index) => itm ? scopedKey(itm.ManifestId, itm.Id) : `skeleton-${index}`}
        keyboardShouldPersistTaps='handled'
        keyboardDismissMode='on-drag'
        contentContainerStyle={[styles.contentContainer, selection.isActive && { paddingBottom: paddingBottom + SELECTION_BAR_SPACE }]}
        contentInsetAdjustmentBehavior="automatic"
        {...scrollSelected.listProps}
        maxToRenderPerBatch={14}
        windowSize={7}
        removeClippedSubviews={false}
        ListHeaderComponent={<View onLayout={scrollSelected.onListHeaderLayout}>{listHeader}</View>}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.refreshControlTint}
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
                showFolderPath={isSearching}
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
        ListFooterComponent={isSearching && !isLoadingItems && sortedItems.length > 0 ? renderSearchEntireVaultButton() as React.ReactElement : undefined}
      />

      {/* FAB with item type menu; the selection bar takes its place while selecting */}
      {selection.isActive ? (
        <ItemSelectionBar
          selection={selection.selection}
          visibleCount={sortedItems.length}
          folders={allFolders}
          personalManifestId={personalManifestId}
          currentFolder={folderRef}
          onSelectAll={selection.selectAll}
          onClose={exitSelection}
          onDone={async () => {
            // Reload first, so the selected rows stay marked until the list changes, in one step.
            await loadItems();
            exitSelection();
          }}
        />
      ) : (
        <AddItemFab onSelectType={handleAddItem} onShowAllTypes={handleShowAllTypes} />
      )}

      {/* Filter menu overlay */}
      {renderFilterOverlay()}

      {/* List menu overlay */}
      <ListMenu
        visible={showSortMenu}
        onStartSelection={sortedItems.length > 0 && !selection.isActive ? enterSelection : undefined}
        sortOrder={sortOrder}
        onSelect={changeSortOrder}
        actions={folderMenuActions}
        onClose={() => setShowSortMenu(false)}
        topOffset={Platform.OS === 'ios' ? menuTopOffset : undefined}
      />

      {/* Folder picker of the item context menu's Move */}
      {movePickerElement}

      <ItemTypePickerSheet isOpen={isTypePickerOpen} onClose={() => setIsTypePickerOpen(false)} addParams={{ folderId: folderRef.Id, folderManifestId: folderRef.ManifestId }} />

      {folderDialogs}
      <FolderModal
        isOpen={showCreateSubfolderModal}
        onClose={() => setShowCreateSubfolderModal(false)}
        onSave={handleCreateSubfolder}
        initialName=""
        mode="create"
      />
    </ThemedContainer>
  );
}
