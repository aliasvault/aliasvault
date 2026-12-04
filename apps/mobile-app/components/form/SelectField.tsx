import { MenuView } from '@react-native-menu/menu';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { getFieldChoices } from '@aliasvault/client/items/FieldOptions';
import type { FieldOption } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

type SelectFieldProps = {
  label: string;
  value: string;
  options: readonly FieldOption[];
  onChange: (value: string) => void;
  testID?: string;
};

/**
 * Labeled dropdown of a field with fixed options, with an empty first choice for not set; a native menu anchored to the field with a checkmark on the current choice.
 */
export function SelectField({ label, value, options, onChange, testID }: SelectFieldProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const { choices, selected } = getFieldChoices(options, value);
  const entries = [{ value: '', title: '-' }, ...choices.map(choice => ({ value: choice.value, title: choice.labelKey ? t(choice.labelKey) : choice.value }))];
  const selectedEntry = entries.find(entry => entry.value === selected) ?? entries[0];

  const styles = StyleSheet.create({
    box: {
      alignItems: 'center',
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      flexDirection: 'row',
    },
    container: {
      marginBottom: 4,
    },
    label: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: 4,
    },
    text: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      padding: 10,
    },
  });

  return (
    <View style={styles.container}>
      <ThemedText style={styles.label}>{label}</ThemedText>
      <MenuView actions={entries.map((entry, index) => ({ id: String(index), title: entry.title, state: entry.value === selected ? 'on' : 'off' }))} onPressAction={({ nativeEvent }) => onChange(entries[Number(nativeEvent.event)].value)}>
        <View style={styles.box} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: selectedEntry.title }} testID={testID}>
          <ThemedText style={styles.text} numberOfLines={1}>{selectedEntry.title}</ThemedText>
          <UiIcon name="chevron-down" size={16} color={colors.textMuted} style={{ marginRight: 10 }} />
        </View>
      </MenuView>
    </View>
  );
}
