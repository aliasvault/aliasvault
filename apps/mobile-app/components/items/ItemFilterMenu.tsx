import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { FEATURE_FILTERS, ItemFilter, isItemTypeFilter, type ItemFilterCounts, type ItemFilterType } from '@aliasvault/client/items/ItemFilters';
import { ITEM_TYPES, itemTypeTitleKey } from '@aliasvault/client/items/ItemTypeRegistry';

import { useColors } from '@/hooks/useColorScheme';

import { DropdownMenu } from '@/components/common/DropdownMenu';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';
import { UiIcon } from '@/components/ui/UiIcon';

import type { UiIconName } from '@aliasvault/models/icons';

/**
 * Active selection; `'deleted'` means the Recently Deleted page is current
 * and no item filter is highlighted.
 */
export type ItemFilterSelection = ItemFilterType | 'deleted';

interface ItemFilterMenuProps {
  visible: boolean;
  activeFilter: ItemFilterSelection;
  /** How many items each filter matches; leave out to show no counts. */
  counts?: ItemFilterCounts;
  recentlyDeletedCount: number;
  /** Optional override for the overlay's top offset (used to position below custom headers). */
  topOffset?: number;
  onSelectFilter: (filter: ItemFilterType) => void;
  onSelectRecentlyDeleted: () => void;
  onClose: () => void;
}

/**
 * Filter menu overlay used by the items list; all items and the item types sit on a second panel. The caller renders its own trigger
 * (e.g. in the screen header) and controls the `visible` flag.
 */
export function ItemFilterMenu({
  visible,
  activeFilter,
  counts,
  recentlyDeletedCount,
  topOffset,
  onSelectFilter,
  onSelectRecentlyDeleted,
  onClose,
}: ItemFilterMenuProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const [showTypes, setShowTypes] = useState(false);

  // Open on the main panel every time.
  useEffect(() => {
    if (!visible) {
      setShowTypes(false);
    }
  }, [visible]);

  if (!visible) {
    return null;
  }

  const styles = StyleSheet.create({
    item: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    icon: {
      width: 20,
    },
    itemActive: {
      backgroundColor: colors.primary + '20',
    },
    itemText: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 14,
    },
    itemTextActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    backText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
    },
    separator: {
      backgroundColor: colors.accentBorder,
      height: 1,
    },
    trailing: {
      alignItems: 'center',
      flexDirection: 'row',
      flexShrink: 1,
      gap: 4,
      marginLeft: 'auto',
      paddingLeft: 12,
    },
    count: {
      color: colors.textMuted,
      fontSize: 14,
      fontVariant: ['tabular-nums'],
      marginLeft: 'auto',
      paddingLeft: 12,
    },
    countActive: {
      color: colors.primary,
    },
  });

  const handlePickFilter = (filter: ItemFilterType): void => {
    onClose();
    onSelectFilter(filter);
  };

  const handleRecentlyDeleted = (): void => {
    onClose();
    onSelectRecentlyDeleted();
  };

  const isActive = (filter: ItemFilterType): boolean => activeFilter === filter;
  const isRecentlyDeletedActive = activeFilter === 'deleted';
  const activeTypeKey = activeFilter !== 'deleted' && isItemTypeFilter(activeFilter) ? itemTypeTitleKey(activeFilter) : null;
  const isItemsActive = isActive(ItemFilter.All) || activeTypeKey !== null;

  /**
   * The item count at the end of a row; nothing for zero or when counts are not known.
   */
  const renderCount = (value: number | undefined, active: boolean): React.ReactNode => (value ? (
    <ThemedText style={[styles.count, active && styles.countActive]}>{value}</ThemedText>
  ) : null);

  /**
   * A row with a neutral icon, a label and a count.
   */
  const renderRow = (key: string, icon: UiIconName, label: string, count: number | undefined, active: boolean, onPress: () => void): React.ReactNode => (
    <TouchableOpacity key={key} style={[styles.item, active && styles.itemActive]} onPress={onPress}>
      <UiIcon name={icon} size={20} color={active ? colors.primary : colors.textMuted} style={styles.icon} />
      <ThemedText style={[styles.itemText, active && styles.itemTextActive]}>{label}</ThemedText>
      {renderCount(count, active)}
    </TouchableOpacity>
  );

  if (showTypes) {
    return (
      <DropdownMenu onClose={onClose} top={topOffset}>
        <TouchableOpacity style={styles.item} onPress={() => setShowTypes(false)} accessibilityLabel={t('common.back')}>
          <UiIcon name="chevron-left" size={20} color={colors.textMuted} style={styles.icon} />
          <ThemedText style={styles.backText}>{t('items.title')}</ThemedText>
        </TouchableOpacity>
        <ThemedView style={styles.separator} />
        {renderRow(ItemFilter.All, 'collection', t('common.all'), counts?.[ItemFilter.All], isActive(ItemFilter.All), () => handlePickFilter(ItemFilter.All))}
        {ITEM_TYPES.map((option) => (
          <TouchableOpacity
            key={option.type}
            style={[styles.item, isActive(option.type) && styles.itemActive]}
            onPress={() => handlePickFilter(option.type)}
          >
            <UiIcon name={option.icon} size={20} color={option.color} style={styles.icon} />
            <ThemedText style={[styles.itemText, isActive(option.type) && styles.itemTextActive]}>
              {t(option.titleKey)}
            </ThemedText>
            {renderCount(counts?.[option.type], isActive(option.type))}
          </TouchableOpacity>
        ))}
      </DropdownMenu>
    );
  }

  return (
    <DropdownMenu onClose={onClose} top={topOffset}>
      {/* Items: all or one type, opens the type panel */}
      <TouchableOpacity style={[styles.item, isItemsActive && styles.itemActive]} onPress={() => setShowTypes(true)}>
        <UiIcon name="collection" size={20} color={isItemsActive ? colors.primary : colors.textMuted} style={styles.icon} />
        <ThemedText style={[styles.itemText, isItemsActive && styles.itemTextActive]}>{t('items.title')}</ThemedText>
        <View style={styles.trailing}>
          {isItemsActive && <ThemedText style={[styles.itemText, styles.itemTextActive]} numberOfLines={1}>{activeTypeKey ? t(activeTypeKey) : t('common.all')}</ThemedText>}
          <UiIcon name="chevron-right" size={16} color={colors.textMuted} />
        </View>
      </TouchableOpacity>

      <ThemedView style={styles.separator} />

      {/* Passkeys / Attachments / TOTP */}
      {FEATURE_FILTERS.map(({ filter, icon, titleKey }) => renderRow(filter, icon, t(titleKey), counts?.[filter], isActive(filter), () => handlePickFilter(filter)))}

      <ThemedView style={styles.separator} />

      {/* Recently deleted */}
      {renderRow('deleted', 'trash', t('items.recentlyDeleted.title'), recentlyDeletedCount, isRecentlyDeletedActive, handleRecentlyDeleted)}
    </DropdownMenu>
  );
}
