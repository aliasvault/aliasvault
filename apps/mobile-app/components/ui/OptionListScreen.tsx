import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionList, StyleSheet, Text, TouchableOpacity, View, type SectionListRenderItem } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { taskSheetRaisedColor } from '@/components/common/TaskSheet';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedText } from '@/components/themed/ThemedText';
import { SearchField } from '@/components/ui/SearchField';
import { UiIcon } from '@/components/ui/UiIcon';

/** One option of the list: the stored value and its label. */
export type OptionListItem = { value: string; label: string };

/** A group of options, with an optional title and description above it. */
export type OptionListSection = { title?: string; description?: string; options: OptionListItem[] };

type OptionListScreenProps = {
  sections: OptionListSection[];
  selected: string;
  onSelect: (value: string) => void;
  description?: string;
  searchPlaceholder?: string;
  matches?: (option: OptionListItem, query: string) => boolean;
  testID?: string;
  inTaskSheet?: boolean;
};

/** A section as the list renders it. */
type ListSection = { key: string; title?: string; description?: string; first: boolean; data: OptionListItem[] };

/**
 * A settings subview, or the content of a full task sheet, that lists options with a check on the selected one, optionally grouped and searchable.
 */
export function OptionListScreen({ sections, selected, onSelect, description, searchPlaceholder, matches, testID, inTaskSheet = false }: OptionListScreenProps): React.ReactNode {
  const colors = useColors();
  const { t } = useTranslation();
  const [search, setSearch] = useState('');

  const query = search.trim().toLowerCase();
  const listSections = useMemo((): ListSection[] => {
    /**
     * Whether an option matches the search.
     */
    const isMatch = (option: OptionListItem): boolean => (matches ? matches(option, query) : option.label.toLowerCase().includes(query));
    return sections
      .map((section, index) => ({ key: String(index), title: section.title, description: section.description, data: query ? section.options.filter(isMatch) : section.options }))
      .filter(section => section.data.length > 0)
      .map((section, index) => ({ ...section, first: index === 0 }));
  }, [sections, query, matches]);

  const styles = StyleSheet.create({
    description: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: 16,
    },
    hint: {
      color: colors.textMuted,
      fontSize: 14,
    },
    listContent: {
      paddingBottom: 32,
      // A task sheet already spaces its content from its header.
      paddingTop: inTaskSheet ? 0 : 16,
    },
    option: {
      alignItems: 'center',
      backgroundColor: inTaskSheet ? taskSheetRaisedColor(colors) : colors.accentBackground,
      borderBottomColor: colors.accentBorder,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    optionFirst: {
      borderTopLeftRadius: 10,
      borderTopRightRadius: 10,
    },
    optionLast: {
      borderBottomLeftRadius: 10,
      borderBottomRightRadius: 10,
      borderBottomWidth: 0,
    },
    optionText: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
    },
    searchField: {
      marginBottom: 16,
    },
    sheetContainer: {
      flex: 1,
    },
    sectionDescription: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    sectionHeader: {
      marginBottom: 8,
    },
    sectionHeaderSpaced: {
      marginTop: 24,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: '600',
      marginBottom: 4,
    },
  });

  /**
   * An option row, with a check on the selected one.
   */
  const renderItem: SectionListRenderItem<OptionListItem, ListSection> = ({ item, index, section }) => (
    <TouchableOpacity style={[styles.option, index === 0 && styles.optionFirst, index === section.data.length - 1 && styles.optionLast]} onPress={() => onSelect(item.value)} accessibilityRole="button" accessibilityState={{ selected: item.value === selected }} testID={testID ? `${testID}-${item.value || 'automatic'}` : undefined}>
      <ThemedText style={styles.optionText}>{item.label}</ThemedText>
      {item.value === selected && <UiIcon name="check" size={20} color={colors.primary} />}
    </TouchableOpacity>
  );

  /**
   * The title and description above a section, when it has them.
   */
  const renderSectionHeader = ({ section }: { section: ListSection }): React.ReactNode => {
    if (!section.title && !section.description) {
      return null;
    }
    return (
      <View style={[styles.sectionHeader, !section.first && styles.sectionHeaderSpaced]}>
        {section.title ? <ThemedText style={styles.sectionTitle}>{section.title}</ThemedText> : null}
        {section.description ? <ThemedText style={styles.sectionDescription}>{section.description}</ThemedText> : null}
      </View>
    );
  };

  const header = (
    <>
      {description ? <ThemedText style={styles.description}>{description}</ThemedText> : null}
      {searchPlaceholder ? <SearchField style={styles.searchField} placeholder={searchPlaceholder} value={search} onChangeText={setSearch} testID={testID ? `${testID}-search` : undefined} clearTestID={testID ? `${testID}-clear-search` : undefined} /> : null}
    </>
  );

  const list = (
    <SectionList
      sections={listSections}
      keyExtractor={item => `option-${item.value}`}
      renderItem={renderItem}
      renderSectionHeader={renderSectionHeader}
      stickySectionHeadersEnabled={false}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets={inTaskSheet}
      ListHeaderComponent={header}
      ListEmptyComponent={query ? <Text style={styles.hint}>{t('items.search.noResultsFoundMessage')}</Text> : undefined}
    />
  );

  return inTaskSheet ? <View style={styles.sheetContainer}>{list}</View> : <ThemedContainer>{list}</ThemedContainer>;
}
