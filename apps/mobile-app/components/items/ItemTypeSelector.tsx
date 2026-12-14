import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { MenuView } from '@react-native-menu/menu';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View, StyleSheet } from 'react-native';

import { ITEM_TYPES, getItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import type { ItemType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { itemTypeAndroidDrawable, itemTypeIosImage } from '@/components/items/ItemTypeOptions';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

type ItemTypeSelectorProps = {
  selectedType: ItemType;
  onTypeChange: (type: ItemType) => void;
  actions?: React.ReactNode;
  notice?: React.ReactNode;
};

/**
 * The bar above the item form: the item type, which opens a native menu of the types, room for item actions at the right and a notice below.
 */
export const ItemTypeSelector: React.FC<ItemTypeSelectorProps> = ({
  selectedType,
  onTypeChange,
  actions,
  notice,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const selectedTypeOption = getItemTypeInfo(selectedType);

  const styles = StyleSheet.create({
    actions: {
      borderLeftColor: colors.primary + '40',
      borderLeftWidth: 1,
      flexDirection: 'row',
    },
    bar: {
      backgroundColor: colors.primary + '15',
      borderColor: colors.primary,
      borderRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
    },
    container: {
      alignItems: 'center',
      flex: 1,
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    dropdownIcon: {
      marginLeft: 4,
    },
    labelContainer: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      marginLeft: 8,
    },
    wrapper: {
      marginBottom: 16,
    },
    labelText: {
      color: colors.primary,
      fontSize: 12,
      opacity: 0.8,
    },
    menu: {
      flex: 1,
    },
    notice: {
      marginTop: 6,
      paddingHorizontal: 4,
    },
    valueContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
    },
    valueIcon: {
      marginRight: 8,
    },
    valueText: {
      color: colors.primary,
      fontWeight: '600',
      fontSize: 14,
      flexShrink: 1,
    },
  });

  return (
    <View style={styles.wrapper}>
      <View style={styles.bar}>
        <MenuView
          style={styles.menu}
          actions={ITEM_TYPES.map(option => ({ id: option.type, title: t(option.titleKey), state: option.type === selectedType ? 'on' : 'off', image: Platform.OS === 'ios' ? itemTypeIosImage(option).uri : itemTypeAndroidDrawable(option), imageColor: option.color }))}
          onPressAction={({ nativeEvent }) => {
            const option = ITEM_TYPES.find(entry => entry.type === nativeEvent.event);
            if (option) {
              onTypeChange(option.type);
            }
          }}
        >
          <View style={styles.container} accessible accessibilityRole="button" accessibilityLabel={t('itemTypes.typeLabel')} accessibilityValue={{ text: selectedTypeOption ? t(selectedTypeOption.titleKey) : '' }}>
            <View style={styles.valueContainer}>
              {selectedTypeOption && (
                <UiIcon
                  name={selectedTypeOption.icon}
                  size={20}
                  color={colors.primary}
                  style={styles.valueIcon}
                />
              )}
              <ThemedText style={styles.valueText} numberOfLines={1}>
                {selectedTypeOption ? t(selectedTypeOption.titleKey) : ''}
              </ThemedText>
            </View>

            <View style={styles.labelContainer}>
              <ThemedText style={styles.labelText} numberOfLines={1}>
                {t('itemTypes.typeLabel')}
              </ThemedText>
              <MaterialIcons
                name="keyboard-arrow-down"
                size={24}
                color={colors.primary}
                style={styles.dropdownIcon}
              />
            </View>
          </View>
        </MenuView>
        {actions && <View style={styles.actions}>{actions}</View>}
      </View>
      {notice && <View style={styles.notice}>{notice}</View>}
    </View>
  );
};

