import { MenuView } from '@react-native-menu/menu';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { itemTypeSupportsAutofill } from '@aliasvault/client/items/ItemTypeRegistry';
import type { Item } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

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
        <UiIcon name="cog" size={18} color={colors.primary} />
      </View>
    </MenuView>
  );
};

const styles = StyleSheet.create({
  gear: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
});
