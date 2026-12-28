import React from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, TouchableOpacity } from 'react-native';
import ContextMenu, { type ContextMenuAction } from 'react-native-context-menu-view';

import { FolderIcon } from '@/components/folders/FolderIcon';
import { useColors } from '@/hooks/useColorScheme';

import type MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { SFSymbol } from 'expo-symbols';

/**
 * Folder with item count for display.
 */
export type FolderWithCount = {
  id: string;
  manifestId: string;
  name: string;
  itemCount: number;
  isShared?: boolean;
};

/**
 * An entry of the folder menu, with its icon for each kind of menu: SF Symbol, Android drawable and Material icon.
 */
export type FolderMenuAction = {
  title: string;
  ios: SFSymbol;
  android: string;
  material: React.ComponentProps<typeof MaterialIcons>['name'];
  destructive?: boolean;
  onPress: () => void;
};

interface IFolderPillProps {
  folder: FolderWithCount;
  onPress: () => void;
  menuActions: FolderMenuAction[];
  isHighlighted?: boolean;
}

/** Below the system's long-press time, so a long-press that opens the menu never counts as a tap on release. */
const LONG_PRESS_MS = 300;

/**
 * FolderPill component
 *
 * Displays a folder as a compact pill/tag that can be clicked to navigate into.
 * Designed to be displayed inline with other folder pills. A long-press opens the folder menu.
 */
export const FolderPill: React.FC<IFolderPillProps> = ({ folder, onPress, menuActions, isHighlighted = false }) => {
  const { t } = useTranslation();
  const colors = useColors();

  const styles = StyleSheet.create({
    container: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderColor: isHighlighted ? colors.primary : colors.accentBorder,
      borderRadius: 20,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    folderName: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '500',
      includeFontPadding: false,
      maxWidth: 120,
    },
    itemCount: {
      color: colors.textMuted,
      fontSize: 12,
      includeFontPadding: false,
      marginTop: 1,
    },
  });

  const entries: FolderMenuAction[] = [{ title: t('common.open'), ios: 'eye', android: 'ic_ui_eye', material: 'visibility', onPress }, ...menuActions];

  /**
   * An entry as the native menu takes it.
   */
  const toNative = ({ title, ios, android, destructive }: FolderMenuAction): ContextMenuAction => ({ title, destructive, ...(Platform.OS === 'ios' ? { systemIcon: ios } : { icon: android }) });

  return (
    <ContextMenu
      actions={entries.map(toNative)}
      onPress={event => entries[event.nativeEvent.index]?.onPress()}
      previewBackgroundColor={colors.accentBackground}
      borderRadius={20}
    >
      <TouchableOpacity style={styles.container} onPress={onPress} onLongPress={() => undefined} delayLongPress={LONG_PRESS_MS} activeOpacity={0.7}>
        <FolderIcon isShared={folder.isShared} size={16} color={colors.tint} />
        <Text style={styles.folderName} numberOfLines={1} ellipsizeMode="tail">
          {folder.name}
        </Text>
        {folder.itemCount > 0 && (
          <Text style={styles.itemCount}>{folder.itemCount}</Text>
        )}
      </TouchableOpacity>
    </ContextMenu>
  );
};

export default FolderPill;
