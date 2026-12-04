import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFrameSize } from 'expo-router/react-navigation';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ItemType } from '@aliasvault/models/vault';
import { HapticsUtility } from '@/utils/HapticsUtility';

import { useColors } from '@/hooks/useColorScheme';

import { PRIMARY_ITEM_TYPE_OPTIONS, SECONDARY_ITEM_TYPE_OPTIONS, type ItemTypeOption } from '@/components/items/ItemTypeOptions';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

const isIos = Platform.OS === 'ios';

/** Left edge of the row text, where the separators start. */
const TEXT_INSET = 16 + 36 + 12;

/**
 * All item types to create with a short explanation each, in a sheet sized to its content.
 */
export function ItemTypePickerScreen(): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  // The height of the items stack: an Android sheet opens inside it (above the tab bar), an iOS sheet over the whole window.
  const stackHeight = useFrameSize(frame => frame.height);
  const params = useLocalSearchParams<{ itemUrl?: string; itemName?: string; folderId?: string; folderManifestId?: string }>();

  /**
   * Open the add screen for the type, with the params this screen got; a replace, so saving there returns to the list.
   */
  const selectType = useCallback((type: ItemType): void => {
    HapticsUtility.impact();
    router.replace({ pathname: '/(tabs)/items/add', params: { ...params, itemType: type } });
  }, [params, router]);

  const styles = StyleSheet.create({
    closeButton: {
      alignItems: 'center',
      backgroundColor: colors.textMuted + '1F',
      borderRadius: 15,
      height: 30,
      justifyContent: 'center',
      position: 'absolute',
      right: 0,
      width: 30,
    },
    content: {
      gap: isIos ? 20 : 16,
      // Android: the tab bar below the sheet already covers the navigation bar.
      paddingBottom: isIos ? 8 : 16,
      paddingHorizontal: 16,
    },
    container: {
      backgroundColor: colors.modalSurface,
      // A sheet taller than the space it opens in (many types, large text) is cut off, so the list scrolls instead.
      maxHeight: (isIos ? windowHeight : stackHeight) - insets.top - 24,
    },
    description: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 2,
    },
    /* Android: the Material drag handle of a bottom sheet. */
    dragHandle: {
      alignSelf: 'center',
      backgroundColor: colors.textMuted,
      borderRadius: 2,
      height: 4,
      marginVertical: 22,
      opacity: 0.4,
      width: 32,
    },
    group: {
      backgroundColor: colors.modalSurfaceRaised,
      borderRadius: isIos ? 12 : 16,
      overflow: 'hidden',
    },
    header: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 30,
    },
    /* The title bar above the list, which stays in place while the list scrolls. */
    headerBar: {
      paddingBottom: isIos ? 20 : 16,
      paddingHorizontal: 16,
      paddingTop: isIos ? 20 : 0,
    },
    headerTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '600',
      paddingHorizontal: 40,
      textAlign: 'center',
    },
    icon: {
      alignItems: 'center',
      borderRadius: 8,
      height: 36,
      justifyContent: 'center',
      width: 36,
    },
    /* Sized to its rows, and shrinks to scroll once the sheet reaches its maximum height. */
    list: {
      flexGrow: 0,
      flexShrink: 1,
    },
    row: {
      alignItems: 'center',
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
      fontSize: 16,
      fontWeight: '600',
    },
  });

  /**
   * A group of item types with inset separators, as in the settings screen; iOS rows have a chevron, Android rows a ripple.
   */
  const renderGroup = (options: ItemTypeOption[]): React.ReactNode => (
    <View style={styles.group}>
      {options.map((option, index) => (
        <React.Fragment key={option.type}>
          {index > 0 && <View style={styles.separator} />}
          <Pressable style={({ pressed }) => [styles.row, isIos && pressed && styles.rowPressed]} android_ripple={{ color: colors.accentBorder }} onPress={() => selectType(option.type)} accessibilityRole="button" testID={`select-item-type-${option.type}`}>
            {/* The type's color at about 15% opacity behind its icon. */}
            <View style={[styles.icon, { backgroundColor: option.color + '26' }]}>
              <UiIcon name={option.icon} size={20} color={option.color} />
            </View>
            <View style={styles.text}>
              <ThemedText style={styles.title}>{t(option.titleKey)}</ThemedText>
              <ThemedText style={styles.description}>{t(option.descriptionKey)}</ThemedText>
            </View>
            {isIos && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
          </Pressable>
        </React.Fragment>
      ))}
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerBar}>
        {/* An Android bottom sheet closes by dragging, tapping outside or going back, so it has a drag handle instead of a close button. */}
        {!isIos && <View style={styles.dragHandle} />}
        <View style={styles.header}>
          <ThemedText style={styles.headerTitle} numberOfLines={1}>{t('items.addNewItem')}</ThemedText>
          {isIos && (
            <Pressable style={styles.closeButton} onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              <Ionicons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
      </View>
      {/* Nested scrolling lets the Android bottom sheet scroll the list back up before it drags the sheet down. */}
      <ScrollView style={styles.list} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="never" alwaysBounceVertical={false} nestedScrollEnabled>
        {renderGroup(PRIMARY_ITEM_TYPE_OPTIONS)}
        {renderGroup(SECONDARY_ITEM_TYPE_OPTIONS)}
      </ScrollView>
    </View>
  );
}
