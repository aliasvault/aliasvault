import { MenuView } from '@react-native-menu/menu';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';

import { EMPTY_CHOICE_LABEL, getFieldChoices } from '@aliasvault/client/items/fieldRules/FieldOptions';

import { useColors } from '@/hooks/useColorScheme';

import { ModalWrapper } from '@/components/common/ModalWrapper';
import { ThemedText } from '@/components/themed/ThemedText';
import { SearchField } from '@/components/ui/SearchField';
import { UiIcon } from '@/components/ui/UiIcon';

/** Lists longer than this (the countries) open a searchable list instead of a native menu. */
const MENU_LIMIT = 20;

type SelectFieldProps = {
  fieldKey: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
};

/**
 * Labeled dropdown of a field with fixed options, showing a dimmed en dash when not set; a native menu anchored to the field
 * with a checkmark on the current choice, or a searchable list for a long one.
 */
export function SelectField({ fieldKey, label, value, onChange, testID }: SelectFieldProps): React.ReactNode {
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const [isListOpen, setIsListOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { choices, selected } = getFieldChoices(fieldKey, value, t, i18n.language);
  const entries = [{ value: '', title: EMPTY_CHOICE_LABEL }, ...choices.map(choice => ({ value: choice.value, title: choice.label }))];
  const selectedEntry = entries.find(entry => entry.value === selected) ?? entries[0];
  const query = search.trim().toLowerCase();
  const results = query ? entries.filter(entry => entry.value && (entry.title.toLowerCase().includes(query) || entry.value.toLowerCase() === query)) : entries;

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
    list: {
      height: 360,
      marginTop: 12,
    },
    noResults: {
      color: colors.textMuted,
      fontSize: 14,
      paddingVertical: 12,
    },
    option: {
      alignItems: 'center',
      borderBottomColor: colors.accentBorder,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      paddingVertical: 12,
    },
    optionText: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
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

  /**
   * Close the searchable list and clear its search.
   */
  const closeList = (): void => {
    setIsListOpen(false);
    setSearch('');
  };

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
      <ModalWrapper isOpen={isListOpen} onClose={closeList} title={label} keyboardAvoiding showCloseButton showHeaderBorder={false}>
        <SearchField placeholder={label} value={search} onChangeText={setSearch} testID={testID ? `${testID}-search` : undefined} />
        <FlatList
          style={styles.list}
          data={results}
          keyExtractor={entry => entry.value || 'none'}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={20}
          ListEmptyComponent={<ThemedText style={styles.noResults}>{t('items.search.noResultsFoundMessage')}</ThemedText>}
          renderItem={({ item: entry }) => (
            <TouchableOpacity style={styles.option} onPress={() => { onChange(entry.value); closeList(); }} testID={testID ? `${testID}-${entry.value || 'none'}` : undefined}>
              <ThemedText style={styles.optionText}>{entry.title}</ThemedText>
              {entry.value === selected && <UiIcon name="check" size={20} color={colors.primary} />}
            </TouchableOpacity>
          )}
        />
      </ModalWrapper>
    </View>
  );
}
