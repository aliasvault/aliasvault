import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, StyleSheet, Modal, TouchableWithoutFeedback, TouchableOpacity } from 'react-native';

import type { ItemType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ModalBackdrop } from '@/components/common/ModalBackdrop';
import { ITEM_TYPE_OPTIONS } from '@/components/items/ItemTypeOptions';
import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { UiIcon } from '@/components/ui/UiIcon';

type ItemTypeSelectorProps = {
  selectedType: ItemType;
  onTypeChange: (type: ItemType) => void;
};

/**
 * Item type selector component with dropdown menu.
 */
export const ItemTypeSelector: React.FC<ItemTypeSelectorProps> = ({
  selectedType,
  onTypeChange,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [showDropdown, setShowDropdown] = useState(false);

  const selectedTypeOption = ITEM_TYPE_OPTIONS.find(opt => opt.type === selectedType);

  const styles = StyleSheet.create({
    checkIcon: {
      marginLeft: 'auto',
    },
    container: {
      backgroundColor: colors.primary + '15',
      borderColor: colors.primary,
      borderRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 12,
      marginBottom: 16,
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
                {ITEM_TYPE_OPTIONS.map((option, index) => (
                  <TouchableOpacity
                    key={option.type}
                    style={[
                      styles.optionButton,
                      index === ITEM_TYPE_OPTIONS.length - 1 && { borderBottomWidth: 0 },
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

