import React from 'react';
import { Pressable, View, StyleSheet } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { SelectCheckbox } from '@/components/common/SelectCheckbox';
import { ThemedText } from '@/components/themed/ThemedText';

type CustomFieldLabelProps = {
  label: string;
  /** The control at the end of the row: the field's menu. */
  trailing?: React.ReactNode;
  /** Makes the label the toggle of a checkbox field, with the box before it. */
  checkbox?: { checked: boolean; onToggle: () => void };
}

/** Label row for a custom field, with its controls at the end. */
export const CustomFieldLabel: React.FC<CustomFieldLabelProps> = ({
  label,
  trailing,
  checkbox
}) => {
  const colors = useColors();

  const styles = StyleSheet.create({
    checkboxLabel: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 16,
    },
    checkboxToggle: {
      alignItems: 'center',
      flexDirection: 'row',
      flexShrink: 1,
      minHeight: 44,
    },
    container: {
      alignItems: 'center',
      flexDirection: 'row',
    },
    label: {
      color: colors.textMuted,
      flexShrink: 1,
      fontSize: 12,
    },
    trailing: {
      alignItems: 'center',
      flexDirection: 'row',
      marginLeft: 'auto',
    },
  });

  return (
    <View style={styles.container}>
      {checkbox ? (
        <Pressable style={styles.checkboxToggle} onPress={checkbox.onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: checkbox.checked }} accessibilityLabel={label}>
          <SelectCheckbox isSelected={checkbox.checked} />
          <ThemedText style={styles.checkboxLabel}>{label}</ThemedText>
        </Pressable>
      ) : (
        <ThemedText style={styles.label}>{label}</ThemedText>
      )}
      {trailing && <View style={styles.trailing}>{trailing}</View>}
    </View>
  );
};
