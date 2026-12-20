import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { PRIMARY_ITEM_TYPES, SECONDARY_ITEM_TYPES, type ItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import type { ItemType } from '@aliasvault/models/vault';
import { HapticsUtility } from '@/utils/HapticsUtility';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet, taskSheetRaisedColor } from '@/components/common/TaskSheet';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

const isIos = Platform.OS === 'ios';

/** Left edge of the row text, where the separators start. */
const TEXT_INSET = 16 + 24 + 12;

/** What the add screen gets along with the picked type. */
export type AddItemParams = { itemUrl?: string; itemName?: string; folderId?: string; folderManifestId?: string };

type ItemTypePickerSheetProps = {
  isOpen: boolean;
  onClose: () => void;
  addParams: AddItemParams;
};

/**
 * All item types to create with a short explanation each, in a full task sheet (a full screen page on Android).
 */
export function ItemTypePickerSheet({ isOpen, onClose, addParams }: ItemTypePickerSheetProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const router = useRouter();

  /**
   * Open the add screen for the type; a replace of the sheet, so saving there returns to the list.
   */
  const selectType = useCallback((type: ItemType): void => {
    HapticsUtility.impact();
    router.replace({ pathname: '/(tabs)/items/add', params: { ...addParams, itemType: type } });
  }, [addParams, router]);

  const styles = StyleSheet.create({
    chevron: {
      alignSelf: 'center',
    },
    description: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 2,
    },
    group: {
      backgroundColor: taskSheetRaisedColor(colors),
      borderRadius: isIos ? 12 : 16,
      overflow: 'hidden',
    },
    groups: {
      gap: isIos ? 20 : 16,
    },
    /** Centers the glyph on the title's lowercase letters rather than its line box, which reads as too high. */
    icon: {
      marginTop: 2,
    },
    row: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      minHeight: 64,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    rowPressed: {
      backgroundColor: colors.accentBorder,
    },
    separator: {
      backgroundColor: colors.accentBorder,
      height: StyleSheet.hairlineWidth,
      marginLeft: TEXT_INSET,
    },
    text: {
      flex: 1,
    },
    title: {
      color: colors.text,
      fontSize: isIos ? 17 : 16,
    },
  });

  /**
   * A group of item types with inset separators, as in the settings screen; iOS rows have a chevron, Android rows a ripple.
   */
  const renderGroup = (options: readonly ItemTypeInfo[]): React.ReactNode => (
    <View style={styles.group}>
      {options.map((option, index) => (
        <React.Fragment key={option.type}>
          {index > 0 && <View style={styles.separator} />}
          <Pressable style={({ pressed }) => [styles.row, isIos && pressed && styles.rowPressed]} android_ripple={{ color: colors.accentBorder }} onPress={() => selectType(option.type)} accessibilityRole="button" testID={`select-item-type-${option.type}`}>
            <UiIcon name={option.icon} size={24} color={option.color} style={styles.icon} />
            <View style={styles.text}>
              <ThemedText style={styles.title}>{t(option.titleKey)}</ThemedText>
              <ThemedText style={styles.description}>{t(option.descriptionKey)}</ThemedText>
            </View>
            {isIos && <Ionicons name="chevron-forward" size={20} color={colors.textMuted} style={styles.chevron} />}
          </Pressable>
        </React.Fragment>
      ))}
    </View>
  );

  return (
    <TaskSheet isOpen={isOpen} onClose={onClose} title={t('items.addNewItem')} scrollable testID="item-type-picker-sheet">
      <View style={styles.groups}>
        {renderGroup(PRIMARY_ITEM_TYPES)}
        {renderGroup(SECONDARY_ITEM_TYPES)}
      </View>
    </TaskSheet>
  );
}
