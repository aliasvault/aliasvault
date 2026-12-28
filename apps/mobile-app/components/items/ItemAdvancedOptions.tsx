import { MenuView } from '@react-native-menu/menu';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { itemTypeSupportsAutofill } from '@aliasvault/client/items/ItemTypeRegistry';
import type { Item } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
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
 * Gear in the item type bar that opens the item's less used options in a native menu anchored to it.
 */
export const ItemAdvancedOptions: React.FC<ItemAdvancedOptionsProps> = ({ isHiddenFromAutofill, onHiddenFromAutofillChange }) => {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <MenuView
      style={styles.gear}
      title={t('settings.advancedOptions')}
      isAnchoredToRight
      actions={[{ id: 'show-in-autofill', title: t('items.autofillVisibility.show'), state: isHiddenFromAutofill ? 'off' : 'on' }]}
      onPressAction={() => onHiddenFromAutofillChange(!isHiddenFromAutofill)}
    >
      <View accessible accessibilityRole="button" accessibilityLabel={t('settings.advancedOptions')} testID="item-advanced-options">
        <UiIcon name="cog" size={18} color={colors.textMuted} />
      </View>
    </MenuView>
  );
};

/**
 * The line shown on an item that is hidden from autofill, in the item view and below the type bar while editing.
 */
export const AutofillHiddenLabel: React.FC<{ style?: StyleProp<ViewStyle> }> = ({ style }) => {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <View style={[styles.hiddenLabel, style]} testID="item-autofill-hidden">
      <UiIcon name="eye-off" size={13} color={colors.textMuted} />
      <ThemedText style={[styles.hiddenLabelText, { color: colors.textMuted }]}>{t('items.autofillVisibility.hidden')}</ThemedText>
    </View>
  );
};

const styles = StyleSheet.create({
  gear: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  hiddenLabel: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  hiddenLabelText: {
    fontSize: 12,
  },
});
