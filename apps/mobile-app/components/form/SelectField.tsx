import { MenuView } from '@react-native-menu/menu';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { EMPTY_CHOICE_LABEL, getFieldChoices } from '@aliasvault/client/items/fieldRules/FieldOptions';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet } from '@/components/common/TaskSheet';
import { ThemedText } from '@/components/themed/ThemedText';
import { OptionListScreen, type OptionListItem } from '@/components/ui/OptionListScreen';
import { UiIcon } from '@/components/ui/UiIcon';

/** Lists longer than this (the countries) open a searchable list in a task sheet instead of a native menu. */
const MENU_LIMIT = 20;

type SelectFieldProps = {
  fieldKey: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
};

/**
 * Whether an option matches the search text: the not-set option never does, a code (country) only in full.
 */
const matchesChoice = (option: OptionListItem, query: string): boolean => option.value !== '' && (option.label.toLowerCase().includes(query) || option.value.toLowerCase() === query);

/**
 * Labeled dropdown of a field with fixed options, showing a dimmed en dash when not set; a native menu anchored to the field
 * with a checkmark on the current choice, or a searchable list in a task sheet for a long one.
 */
export function SelectField({ fieldKey, label, value, onChange, testID }: SelectFieldProps): React.ReactNode {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const [isListOpen, setIsListOpen] = useState(false);
  const { choices, selected } = getFieldChoices(fieldKey, value, t, i18n.language);
  const entries = [{ value: '', title: EMPTY_CHOICE_LABEL }, ...choices.map(choice => ({ value: choice.value, title: choice.label }))];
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
    placeholder: {
      color: colors.placeholder,
    },
    text: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      padding: 10,
    },
  });

  const box = (
    <View style={styles.box} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: selectedEntry.title }} testID={testID}>
      <ThemedText style={[styles.text, !selectedEntry.value && styles.placeholder]} numberOfLines={1}>{selectedEntry.title}</ThemedText>
      <UiIcon name="chevron-down" size={16} color={colors.textMuted} style={{ marginRight: 10 }} />
    </View>
  );

  if (choices.length <= MENU_LIMIT) {
    return (
      <View style={styles.container}>
        <ThemedText style={styles.label}>{label}</ThemedText>
        <MenuView actions={entries.map((entry, index) => ({ id: String(index), title: entry.title, state: entry.value === selected ? 'on' : 'off' }))} onPressAction={({ nativeEvent }) => onChange(entries[Number(nativeEvent.event)].value)}>
          {box}
        </MenuView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ThemedText style={styles.label}>{label}</ThemedText>
      <Pressable onPress={() => setIsListOpen(true)}>{box}</Pressable>
      <TaskSheet isOpen={isListOpen} onClose={() => setIsListOpen(false)} title={label} testID={testID ? `${testID}-sheet` : undefined}>
        <OptionListScreen
          inTaskSheet
          sections={[{ options: entries.map(entry => ({ value: entry.value, label: entry.title })) }]}
          selected={selected}
          onSelect={(next) => {
            onChange(next);
            setIsListOpen(false);
          }}
          searchPlaceholder={label}
          matches={matchesChoice}
          testID={testID}
        />
      </TaskSheet>
    </View>
  );
}
