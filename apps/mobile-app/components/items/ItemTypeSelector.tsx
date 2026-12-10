import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, StyleSheet, Modal, TouchableWithoutFeedback, TouchableOpacity } from 'react-native';

import { ITEM_TYPES, getItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import type { ItemType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ModalBackdrop } from '@/components/common/ModalBackdrop';
import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { UiIcon } from '@/components/ui/UiIcon';

type ItemTypeSelectorProps = {
  selectedType: ItemType;
  onTypeChange: (type: ItemType) => void;
  actions?: React.ReactNode;
};

/**
 * The bar above the item form: the item type, which opens the type picker, and room for item actions at the right.
 */
export const ItemTypeSelector: React.FC<ItemTypeSelectorProps> = ({
  selectedType,
  onTypeChange,
  actions,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [showDropdown, setShowDropdown] = useState(false);

  const selectedTypeOption = getItemTypeInfo(selectedType);

  const styles = StyleSheet.create({
    checkIcon: {
      marginLeft: 'auto',
    },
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
      marginBottom: 16,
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
    labelText: {
      color: colors.primary,
      fontSize: 12,
      opacity: 0.8,
    },
    modalContainer: {
      flex: 1,
      justifyContent: 'center',
      padding: 20,
    },
    modalContent: {
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 12,
      borderWidth: 1,
    },
    optionButton: {
      alignItems: 'center',
      borderBottomColor: colors.accentBorder,
      borderBottomWidth: 1,
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingVertical: 16,
    },
    optionIcon: {
      marginRight: 12,
    },
    optionText: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      fontWeight: '500',
    },
    optionTextSelected: {
      color: colors.primary,
      fontWeight: '600',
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
    <>
      <View style={styles.bar}>
        <RobustPressable
          onPress={() => setShowDropdown(true)}
          style={styles.container}
        >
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
        </RobustPressable>
        {actions && <View style={styles.actions}>{actions}</View>}
      </View>

      {/* Type Dropdown Modal */}
      <Modal
        visible={showDropdown}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDropdown(false)}
      >
        <ModalBackdrop />
        <TouchableWithoutFeedback onPress={() => setShowDropdown(false)}>
          <View style={styles.modalContainer}>
            <TouchableWithoutFeedback>
              <View style={styles.modalContent}>
                {ITEM_TYPES.map((option, index) => (
                  <TouchableOpacity
                    key={option.type}
                    style={[
                      styles.optionButton,
                      index === ITEM_TYPES.length - 1 && { borderBottomWidth: 0 },
                    ]}
                    onPress={() => {
                      onTypeChange(option.type);
                      setShowDropdown(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <UiIcon
                      name={option.icon}
                      size={24}
                      color={selectedType === option.type ? colors.primary : colors.textMuted}
                      style={styles.optionIcon}
                    />
                    <ThemedText
                      style={[
                        styles.optionText,
                        selectedType === option.type && styles.optionTextSelected,
                      ]}
                    >
                      {t(option.titleKey)}
                    </ThemedText>
                    {selectedType === option.type && (
                      <MaterialIcons
                        name="check"
                        size={24}
                        color={colors.primary}
                        style={styles.checkIcon}
                      />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </>
  );
};

