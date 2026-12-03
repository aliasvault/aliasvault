import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { getItemTypeIcon, getItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import type { ItemType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { itemTypeIconComponents } from '@/components/items/ItemTypeIconComponents';

type ItemTypeEmptyStateProps = {
  itemType: ItemType;
  onCreate: () => void;
};

/**
 * Empty state of an item type filter, shaped like an item row with a dashed border: the type's icon, what the type is for, and a create action.
 */
export const ItemTypeEmptyState: React.FC<ItemTypeEmptyStateProps> = ({ itemType, onCreate }): React.ReactNode => {
  const { t } = useTranslation();
  const colors = useColors();
  const info = getItemTypeInfo(itemType);
  const TypeIcon = itemTypeIconComponents[getItemTypeIcon({ ItemType: itemType, Fields: [] })];

  const styles = StyleSheet.create({
    description: {
      color: colors.textMuted,
      fontSize: 14,
    },
    icon: {
      marginRight: 12,
    },
    row: {
      alignItems: 'center',
      alignSelf: 'stretch',
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderStyle: 'dashed',
      borderWidth: 1,
      flexDirection: 'row',
      padding: 11,
    },
    text: {
      flex: 1,
    },
    title: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 4,
    },
  });

  return (
    <TouchableOpacity style={styles.row} onPress={onCreate} activeOpacity={0.7} accessibilityRole="button" testID={`create-item-${itemType}`}>
      <View style={styles.icon}>
        <TypeIcon width={32} height={32} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{t(info?.addNewKey ?? 'items.addNewItem')}</Text>
        {info && <Text style={styles.description}>{t(info.descriptionKey)}</Text>}
      </View>
    </TouchableOpacity>
  );
};
