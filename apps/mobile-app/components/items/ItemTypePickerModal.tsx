import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TouchableOpacity, useWindowDimensions, View } from 'react-native';

import type { ItemType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ModalWrapper } from '@/components/common/ModalWrapper';
import { PRIMARY_ITEM_TYPE_OPTIONS, SECONDARY_ITEM_TYPE_OPTIONS, type ItemTypeOption } from '@/components/items/ItemTypeOptions';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

type ItemTypePickerModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (type: ItemType) => void;
  onDismiss?: () => void;
};

/**
 * Dialog listing all item types with a short explanation each: the types the "+" menu offers, then below a full-width divider the rest.
 */
export const ItemTypePickerModal: React.FC<ItemTypePickerModalProps> = ({ isOpen, onClose, onSelect, onDismiss }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { height: windowHeight } = useWindowDimensions();

  const styles = StyleSheet.create({
    description: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 2,
    },
    groupSeparator: {
      backgroundColor: colors.accentBorder,
      height: StyleSheet.hairlineWidth,
      marginVertical: 8,
    },
    icon: {
      alignItems: 'center',
      borderRadius: 10,
      height: 40,
      justifyContent: 'center',
      width: 40,
    },
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      paddingVertical: 10,
    },
    separator: {
      backgroundColor: colors.accentBorder,
      height: StyleSheet.hairlineWidth,
      marginLeft: 52,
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
   * The rows of a group of item types.
   */
  const renderTypes = (options: ItemTypeOption[]): React.ReactNode => options.map((option, index) => (
    <View key={option.type}>
      {index > 0 && <View style={styles.separator} />}
      <TouchableOpacity style={styles.row} onPress={() => onSelect(option.type)} activeOpacity={0.7} accessibilityRole="button" testID={`select-item-type-${option.type}`}>
        {/* The type's color at about 15% opacity behind its icon. */}
        <View style={[styles.icon, { backgroundColor: option.color + '26' }]}>
          <UiIcon name={option.icon} size={22} color={option.color} />
        </View>
        <View style={styles.text}>
          <ThemedText style={styles.title}>{t(option.titleKey)}</ThemedText>
          <ThemedText style={styles.description}>{t(option.descriptionKey)}</ThemedText>
        </View>
        <MaterialIcons name="chevron-right" size={22} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  ));

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} onDismiss={onDismiss} title={t('items.addNewItem')} scrollable maxScrollHeight={windowHeight * 0.65} closeOnBackdropPress showCloseButton>
      {renderTypes(PRIMARY_ITEM_TYPE_OPTIONS)}
      <View style={styles.groupSeparator} />
      {renderTypes(SECONDARY_ITEM_TYPE_OPTIONS)}
    </ModalWrapper>
  );
};
