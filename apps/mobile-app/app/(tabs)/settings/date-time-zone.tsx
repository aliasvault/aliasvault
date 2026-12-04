import { getTimeZoneOptions } from '@aliasvault/client/utilities/DisplayFormat';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, TouchableOpacity, type ListRenderItem } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';
import { useVaultMutate } from '@/hooks/useVaultMutate';

import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedText } from '@/components/themed/ThemedText';
import { SearchField } from '@/components/ui/SearchField';
import { UiIcon } from '@/components/ui/UiIcon';
import { useDb } from '@/context/DbContext';
import { useDisplayFormatSettings } from '@/context/DisplayFormatContext';

/** One timezone of the list: the stored value (empty for automatic) and its label. */
type Choice = { value: string; title: string };

/**
 * Searchable list of the timezones, for the timezone the apps show dates and times in.
 */
export default function TimeZoneSettingsScreen(): React.ReactNode {
  const colors = useColors();
  const { t } = useTranslation();
  const router = useRouter();
  const dbContext = useDb();
  const { executeVaultMutation } = useVaultMutate();
  const { automatic, settings, refresh } = useDisplayFormatSettings();
  const [search, setSearch] = useState('');

  const choices = useMemo((): Choice[] => {
    const automaticChoice = { value: '', title: `${t('common.automatic')} (${automatic.timeZone})` };
    return [automaticChoice, ...getTimeZoneOptions(settings.timeZone).map(option => ({ value: option.value, title: option.label }))];
  }, [settings.timeZone, automatic.timeZone, t]);

  // Underscores read as spaces and GMT as UTC, so "new york" finds America/New_York and "gmt+1" finds UTC+1.
  const query = search.trim().toLowerCase().replace(/_/g, ' ').replace(/gmt/g, 'utc');
  const results = useMemo(() => (query ? choices.filter(choice => choice.title.toLowerCase().replace(/_/g, ' ').includes(query)) : choices), [choices, query]);

  /**
   * Store the picked timezone and go back to the date and time settings.
   */
  const handleSelect = useCallback(async (value: string): Promise<void> => {
    const client = dbContext.sqliteClient;
    if (client && value !== settings.timeZone) {
      await executeVaultMutation(() => client.settings.setTimeZone(value));
      await refresh();
    }
    router.back();
  }, [dbContext.sqliteClient, settings.timeZone, executeVaultMutation, refresh, router]);

  const styles = StyleSheet.create({
    hint: {
      color: colors.textMuted,
      fontSize: 14,
    },
    listContent: {
      paddingBottom: 32,
      paddingTop: 16,
    },
    option: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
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
  });

  /**
   * A timezone row, with a check on the stored one.
   */
  const renderItem: ListRenderItem<Choice> = ({ item, index }) => (
    <TouchableOpacity style={[styles.option, index === 0 && styles.optionFirst, index === results.length - 1 && styles.optionLast]} onPress={() => void handleSelect(item.value)} testID={`time-zone-${item.value || 'automatic'}`}>
      <ThemedText style={styles.optionText}>{item.title}</ThemedText>
      {item.value === settings.timeZone && <UiIcon name="check" size={20} color={colors.primary} />}
    </TouchableOpacity>
  );

  return (
    <ThemedContainer>
      <FlatList
        data={results}
        keyExtractor={item => item.value || 'automatic'}
        renderItem={renderItem}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={<SearchField style={styles.searchField} placeholder={t('settings.general.timeZoneLabel')} value={search} onChangeText={setSearch} testID="time-zone-search" clearTestID="time-zone-clear-search" />}
        ListEmptyComponent={<Text style={styles.hint}>{t('items.search.noResultsFoundMessage')}</Text>}
      />
    </ThemedContainer>
  );
}
