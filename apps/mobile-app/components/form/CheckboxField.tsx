import { Pressable, StyleSheet } from 'react-native';

import { checkboxValue, isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';

import { useColors } from '@/hooks/useColorScheme';

import { SelectCheckbox } from '@/components/common/SelectCheckbox';
import { ThemedText } from '@/components/themed/ThemedText';

type CheckboxFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
};

/**
 * Checkbox bound to a checkbox field.
 */
export function CheckboxField({ label, value, onChange, testID }: CheckboxFieldProps): React.ReactNode {
  const colors = useColors();
  const checked = isCheckboxChecked(value);

  const styles = StyleSheet.create({
    container: {
      alignItems: 'center',
      alignSelf: 'stretch',
      flexDirection: 'row',
      marginBottom: 4,
      minHeight: 44,
    },
    label: {
      color: colors.text,
      fontSize: 16,
    },
  });

  return (
    <Pressable style={styles.container} onPress={() => onChange(checkboxValue(!checked))} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} testID={testID}>
      <SelectCheckbox isSelected={checked} />
      <ThemedText style={styles.label}>{label}</ThemedText>
    </Pressable>
  );
}
