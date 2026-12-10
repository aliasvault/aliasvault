import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, Switch, TouchableWithoutFeedback, View } from 'react-native';

import { itemTypeSupportsAutofill } from '@aliasvault/client/items/ItemTypeRegistry';
import type { Item } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ModalBackdrop } from '@/components/common/ModalBackdrop';
import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { UiIcon } from '@/components/ui/UiIcon';

/**
 * Whether the item has any advanced option, and so shows the gear.
 */
export function hasAdvancedOptions(item: Pick<Item, 'ItemType'>): boolean {
  return itemTypeSupportsAutofill(item.ItemType);
}

type ItemAdvancedOptionsProps = {
  isHiddenFromAutofill: boolean;
  onHiddenFromAutofillChange: (hidden: boolean) => void;
};

/**
 * Gear in the item type bar that opens the item's less used options in a small card.
 */
export const ItemAdvancedOptions: React.FC<ItemAdvancedOptionsProps> = ({ isHiddenFromAutofill, onHiddenFromAutofillChange }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [isOpen, setIsOpen] = useState(false);

  const styles = StyleSheet.create({
    gear: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 14,
    },
    header: {
      alignItems: 'center',
      borderBottomColor: colors.accentBorder,
      borderBottomWidth: 1,
      flexDirection: 'row',
      paddingLeft: 16,
      paddingRight: 8,
      paddingVertical: 8,
    },
    label: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      fontWeight: '500',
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
      overflow: 'hidden',
    },
    option: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      padding: 16,
    },
    title: {
      color: colors.text,
      flex: 1,
      fontSize: 17,
      fontWeight: '600',
    },
    titleClose: {
      padding: 8,
    },
  });

  return (
    <>
      <RobustPressable style={styles.gear} onPress={() => setIsOpen(true)} accessibilityLabel={t('settings.advancedOptions')} testID="item-advanced-options">
        <UiIcon name="cog" size={18} color={colors.primary} />
      </RobustPressable>

      <Modal visible={isOpen} transparent animationType="fade" onRequestClose={() => setIsOpen(false)}>
        <ModalBackdrop />
        <TouchableWithoutFeedback onPress={() => setIsOpen(false)}>
          <View style={styles.modalContainer}>
            <TouchableWithoutFeedback>
              <View style={styles.modalContent}>
                <View style={styles.header}>
                  <ThemedText style={styles.title}>{t('settings.advancedOptions')}</ThemedText>
                  <RobustPressable style={styles.titleClose} onPress={() => setIsOpen(false)} accessibilityLabel={t('common.close')}>
                    <UiIcon name="x" size={20} color={colors.textMuted} />
                  </RobustPressable>
                </View>
                <View style={styles.option}>
                  <ThemedText style={styles.label}>{t('items.autofillVisibility.show')}</ThemedText>
                  <Switch
                    value={!isHiddenFromAutofill}
                    onValueChange={(shown) => onHiddenFromAutofillChange(!shown)}
                    trackColor={{ false: colors.accentBorder, true: colors.primary }}
                    accessibilityLabel={t('items.autofillVisibility.show')}
                    testID="item-show-in-autofill"
                  />
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </>
  );
};
