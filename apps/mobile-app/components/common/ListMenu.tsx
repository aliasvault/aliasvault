import { ITEM_SORT_FIELDS, nextSortOrder, sortOrderParts } from '@aliasvault/client/items/ItemSort';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import type { CredentialSortOrder } from '@aliasvault/client/database/repositories/SettingsRepository';

import { useColors } from '@/hooks/useColorScheme';

import { DropdownMenu } from '@/components/common/DropdownMenu';
import { ThemedText } from '@/components/themed/ThemedText';

/**
 * An extra entry at the bottom of a list menu, below a separator.
 */
export interface ListMenuAction {
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  onPress: () => void;
  destructive?: boolean;
}

interface ListMenuProps {
  visible: boolean;
  sortOrder?: CredentialSortOrder;
  onSelect?: (order: CredentialSortOrder) => void;
  onClose: () => void;
  topOffset?: number;
  selection?: { isActive: boolean; onToggle: () => void };
  showFolders?: { isOn: boolean; onToggle: () => void };
  actions?: ListMenuAction[];
}

/**
 * The ellipsis menu of a list.
 */
export function ListMenu({
  visible,
  sortOrder,
  onSelect,
  onClose,
  topOffset,
  selection,
  showFolders,
  actions,
}: ListMenuProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();

  if (!visible) {
    return null;
  }

  const sortParts = sortOrder ? sortOrderParts(sortOrder) : null;

  const styles = StyleSheet.create({
    menuItem: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    menuItemIcon: {
      width: 18,
    },
    menuItemLabel: {
      flex: 1,
    },
    menuItemText: {
      color: colors.text,
      fontSize: 14,
    },
    separator: {
      backgroundColor: colors.accentBorder,
      height: 1,
    },
    menuItemTextActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    heading: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '500',
      paddingBottom: 2,
      paddingHorizontal: 16,
      paddingTop: 8,
    },
  });

  return (
    <DropdownMenu onClose={onClose} top={topOffset} align="end">
      {selection && (
        <>
          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => {
              onClose();
              selection.onToggle();
            }}
            testID="list-select"
          >
            <MaterialIcons name={selection.isActive ? 'check-box-outline-blank' : 'check-box'} size={18} color={colors.text} style={styles.menuItemIcon} />
            <ThemedText style={styles.menuItemText}>
              {selection.isActive ? t('common.selection.disable') : t('common.selection.enable')}
            </ThemedText>
          </TouchableOpacity>
          {(showFolders || onSelect) && <View style={styles.separator} />}
        </>
      )}
      {showFolders && (
        <>
          <ThemedText style={styles.heading}>{t('common.show')}</ThemedText>
          <TouchableOpacity
            style={styles.menuItem}
            onPress={() => {
              onClose();
              showFolders.onToggle();
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: showFolders.isOn }}
            testID="list-show-folders"
          >
            <MaterialIcons name={showFolders.isOn ? 'check-box' : 'check-box-outline-blank'} size={18} color={showFolders.isOn ? colors.primary : colors.textMuted} style={styles.menuItemIcon} />
            <ThemedText style={styles.menuItemText}>{t('items.filters.showFolders')}</ThemedText>
          </TouchableOpacity>
          {onSelect && <View style={styles.separator} />}
        </>
      )}
      {onSelect && sortOrder && ITEM_SORT_FIELDS.map((option) => (
        <TouchableOpacity
          key={option.field}
          style={styles.menuItem}
          onPress={() => {
            onSelect(nextSortOrder(sortOrder, option.field));
            onClose();
          }}
        >
          {sortParts?.field === option.field ? (
            <MaterialIcons
              name="check"
              size={18}
              color={colors.primary}
              style={styles.menuItemIcon}
            />
          ) : (
            <View style={styles.menuItemIcon} />
          )}
          <ThemedText style={[
            styles.menuItemText,
            styles.menuItemLabel,
            sortParts?.field === option.field && styles.menuItemTextActive
          ]}>
            {t(option.labelKey)}
          </ThemedText>
          {sortParts?.field === option.field && (
            <MaterialIcons name={sortParts.direction === 'asc' ? 'arrow-upward' : 'arrow-downward'} size={16} color={colors.primary} />
          )}
        </TouchableOpacity>
      ))}
      {actions && actions.length > 0 && (selection || showFolders || onSelect) && <View style={styles.separator} />}
      {actions?.map((action) => (
        <TouchableOpacity
          key={action.label}
          style={styles.menuItem}
          onPress={() => {
            onClose();
            action.onPress();
          }}
        >
          <MaterialIcons name={action.icon} size={18} color={action.destructive ? colors.destructive : colors.text} style={styles.menuItemIcon} />
          <ThemedText style={[styles.menuItemText, action.destructive && { color: colors.destructive }]}>
            {action.label}
          </ThemedText>
        </TouchableOpacity>
      ))}
    </DropdownMenu>
  );
}

interface SortButtonProps {
  /**
   * Callback when button is pressed.
   */
  onPress: () => void;
  /**
   * Optional style variant for different contexts.
   */
  variant?: 'header' | 'inline';
}

/**
 * Reusable sort button component.
 * Can be used in headers or inline with other controls.
 */
export function SortButton({ onPress, variant = 'inline' }: SortButtonProps): React.ReactNode {
  const colors = useColors();

  const styles = StyleSheet.create({
    button: {
      padding: 8,
      marginRight: variant === 'header' ? 8 : 0,
    },
  });

  return (
    <TouchableOpacity
      style={styles.button}
      onPress={onPress}
    >
      <MaterialIcons
        name="sort"
        size={24}
        color={variant === 'header' ? colors.text : colors.textMuted}
      />
    </TouchableOpacity>
  );
}
