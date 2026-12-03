import { truncateFolderPath } from '@aliasvault/client/items/FolderUtils';
import { getItemSubtitle } from '@aliasvault/client/items/ItemTypeRegistry';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { DisplayItem } from '@/utils/DisplayItem';

import { useColors } from '@/hooks/useColorScheme';

import { ItemIcon } from '@/components/items/ItemIcon';
import { ItemUrlLine } from '@/components/items/ItemUrlLine';
import { RobustPressable } from '@/components/ui/RobustPressable';

type ItemPickerRowProps = {
  item: DisplayItem;
  /** Draws the row as the fixed item the others are picked for. */
  isBase?: boolean;
  /** Makes the row pressable. */
  onPress?: (item: DisplayItem) => void;
  testID?: string;
};

/**
 * An item row for screens where the user picks an item: icon, folder path and name, account label and first URL.
 */
export function ItemPickerRow({ item, isBase = false, onPress, testID }: ItemPickerRowProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const accountLabel = getItemSubtitle(item);
  const styles = StyleSheet.create({
    folderPath: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: 'normal',
    },
    info: {
      flex: 1,
    },
    logo: {
      height: 32,
      width: 32,
    },
    muted: {
      color: colors.textMuted,
      fontSize: 14,
    },
    name: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 2,
    },
    row: {
      alignItems: 'center',
      backgroundColor: isBase ? colors.selectedRowBackground : colors.accentBackground,
      borderColor: isBase ? colors.primary : 'transparent',
      borderRadius: 8,
      borderWidth: 2,
      flexDirection: 'row',
      gap: 12,
      marginBottom: 8,
      padding: 10,
    },
  });

  const content = (
    <>
      <ItemIcon item={item} style={styles.logo} />
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {item.FolderPath && item.FolderPath.length > 0 && <Text style={styles.folderPath}>{truncateFolderPath(item.FolderPath, 3).join(' > ')} &gt; </Text>}
          {item.Name || t('items.untitled')}
        </Text>
        {accountLabel ? <Text style={styles.muted} numberOfLines={1}>{accountLabel}</Text> : null}
        <ItemUrlLine item={item} />
      </View>
    </>
  );

  if (!onPress) {
    return <View style={styles.row} testID={testID}>{content}</View>;
  }
  return (
    <RobustPressable style={styles.row} onPress={() => onPress(item)} testID={testID} accessibilityLabel={item.Name ?? undefined}>
      {content}
    </RobustPressable>
  );
}
