import { DateFormats, TimeFormats, formatDate, formatDatePlaceholder, formatTime, isDateFormat, isTimeFormat, type DisplayFormat } from '@aliasvault/client/utilities/DisplayFormat';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import ContextMenu from 'react-native-context-menu-view';

import type SqliteClient from '@/utils/SqliteClient';

import { useColors } from '@/hooks/useColorScheme';
import { useVaultMutate } from '@/hooks/useVaultMutate';

import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';
import { useDb } from '@/context/DbContext';
import { useDisplayFormatSettings } from '@/context/DisplayFormatContext';

/** The time shown as the example of each time format: 14:30 UTC, shown in UTC. */
const EXAMPLE_TIME = new Date(Date.UTC(2000, 0, 1, 14, 30));

/** One option of a dropdown: the stored value (empty for automatic) and its label. */
type Choice = { value: string; title: string };

/**
 * Date and time settings: the date format, time format and timezone of every date the apps show.
 */
export default function DateTimeSettingsScreen(): React.ReactNode {
  const colors = useColors();
  const { t } = useTranslation();
  const router = useRouter();
  const dbContext = useDb();
  const { executeVaultMutation } = useVaultMutate();
  const { format, automatic, settings, refresh } = useDisplayFormatSettings();

  /**
   * Write a date and time setting, show it at once and sync it.
   */
  const save = useCallback(async (write: (client: SqliteClient) => Promise<void>): Promise<void> => {
    const client = dbContext.sqliteClient;
    if (!client) {
      return;
    }
    await executeVaultMutation(() => write(client));
    await refresh();
  }, [dbContext.sqliteClient, executeVaultMutation, refresh]);

  const today = new Date();
  const datePlaceholder = t('items.birthDatePlaceholder');

  /**
   * The example time of a time format.
   */
  const exampleTime = (timeFormat: DisplayFormat['timeFormat']): string => formatTime(EXAMPLE_TIME, { ...format, timeFormat, timeZone: 'UTC' });

  const dateChoices: Choice[] = [
    { value: '', title: `${t('common.automatic')} (${formatDate(today, { ...format, dateFormat: automatic.dateFormat })})` },
    ...Object.values(DateFormats).map(dateFormat => ({ value: dateFormat, title: `${formatDatePlaceholder(dateFormat, datePlaceholder)} (${formatDate(today, { ...format, dateFormat })})` })),
  ];
  const timeChoices: Choice[] = [
    { value: '', title: `${t('common.automatic')} (${exampleTime(automatic.timeFormat)})` },
    ...Object.values(TimeFormats).map(timeFormat => ({ value: timeFormat, title: exampleTime(timeFormat) })),
  ];
  const timeZoneTitle = settings.timeZone ? settings.timeZone : `${t('common.automatic')} (${automatic.timeZone})`;

  const styles = StyleSheet.create({
    headerText: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 16,
    },
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    rowLabel: {
      color: colors.text,
      fontSize: 16,
    },
    rowValue: {
      color: colors.textMuted,
      flex: 1,
      fontSize: 16,
      textAlign: 'right',
    },
    section: {
      backgroundColor: colors.accentBackground,
      borderRadius: 10,
      overflow: 'hidden',
    },
    separator: {
      backgroundColor: colors.accentBorder,
      height: StyleSheet.hairlineWidth,
      marginLeft: 16,
    },
  });

  /**
   * A row that opens a native dropdown with the choices.
   */
  const renderDropdown = (label: string, choices: Choice[], selected: string, onSelect: (value: string) => void, testID: string): React.ReactNode => {
    const selectedChoice = choices.find(choice => choice.value === selected) ?? choices[0];
    return (
      <ContextMenu dropdownMenuMode actions={choices.map(choice => ({ title: choice.title, selected: choice.value === selectedChoice.value }))} onPress={(event) => onSelect(choices[event.nativeEvent.index].value)}>
        <View style={styles.row} accessible accessibilityRole="button" accessibilityLabel={label} testID={testID}>
          <ThemedText style={styles.rowLabel}>{label}</ThemedText>
          <ThemedText style={styles.rowValue} numberOfLines={1}>{selectedChoice.title}</ThemedText>
          <UiIcon name="chevron-down" size={16} color={colors.textMuted} />
        </View>
      </ContextMenu>
    );
  };

  return (
    <ThemedContainer>
      <ThemedScrollView>
        <ThemedText style={styles.headerText}>{t('settings.general.dateTimeDescription')}</ThemedText>
        <View style={styles.section}>
          {renderDropdown(t('settings.general.dateFormatLabel'), dateChoices, settings.dateFormat, value => void save(client => client.settings.setDateFormat(isDateFormat(value) ? value : '')), 'date-format-select')}
          <View style={styles.separator} />
          {renderDropdown(t('settings.general.timeFormatLabel'), timeChoices, settings.timeFormat, value => void save(client => client.settings.setTimeFormat(isTimeFormat(value) ? value : '')), 'time-format-select')}
          <View style={styles.separator} />
          <TouchableOpacity style={styles.row} onPress={() => router.push('/(tabs)/settings/date-time-zone')} accessibilityRole="button" accessibilityLabel={t('settings.general.timeZoneLabel')} testID="time-zone-link">
            <ThemedText style={styles.rowLabel}>{t('settings.general.timeZoneLabel')}</ThemedText>
            <ThemedText style={styles.rowValue} numberOfLines={1}>{timeZoneTitle}</ThemedText>
            <UiIcon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      </ThemedScrollView>
    </ThemedContainer>
  );
}
