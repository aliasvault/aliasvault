import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { SelectCheckbox } from '@/components/common/SelectCheckbox';

type ConfirmCheckboxProps = {
  isChecked: boolean;
  label: string;
  onChange: (isChecked: boolean) => void;
};

/**
 * A statement the person has to tick before a sheet's action becomes available.
 * Other platform implementations: ConfirmCheckbox.tsx (web, browser extension).
 */
export function ConfirmCheckbox({ isChecked, label, onChange }: ConfirmCheckboxProps): React.ReactNode {
  const colors = useColors();
  const styles = StyleSheet.create({
    label: { color: colors.text, flex: 1, fontSize: 15, fontWeight: '600' },
    row: { alignItems: 'flex-start', flexDirection: 'row', marginTop: 16 },
  });

  return (
    <TouchableOpacity style={styles.row} onPress={() => onChange(!isChecked)} activeOpacity={0.7} accessibilityRole="checkbox" accessibilityState={{ checked: isChecked }} testID="confirm-checkbox">
      <SelectCheckbox isSelected={isChecked} />
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
}
