import { getTimeZoneOptions } from '@aliasvault/client/utilities/DisplayFormat';
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useVaultMutate } from '@/hooks/useVaultMutate';

import { OptionListScreen, type OptionListItem } from '@/components/ui/OptionListScreen';
import { useDb } from '@/context/DbContext';
import { useDisplayFormatSettings } from '@/context/DisplayFormatContext';

/**
 * Whether a timezone matches the search: underscores read as spaces and GMT as UTC, so "new york" finds America/New_York and "gmt+1" finds UTC+1.
 */
const matchesTimeZone = (option: OptionListItem, query: string): boolean => option.label.toLowerCase().replace(/_/g, ' ').includes(query.replace(/_/g, ' ').replace(/gmt/g, 'utc'));

/**
 * Searchable list of the timezones, for the timezone the apps show dates and times in.
 */
export default function TimeZoneSettingsScreen(): React.ReactNode {
  const { t } = useTranslation();
  const router = useRouter();
  const dbContext = useDb();
  const { executeVaultMutation } = useVaultMutate();
  const { automatic, settings, refresh } = useDisplayFormatSettings();

  const sections = useMemo(() => [{ options: [{ value: '', label: `${t('common.automatic')} (${automatic.timeZone})` }, ...getTimeZoneOptions(settings.timeZone)] }], [settings.timeZone, automatic.timeZone, t]);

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

  return <OptionListScreen sections={sections} selected={settings.timeZone} onSelect={value => void handleSelect(value)} searchPlaceholder={t('settings.general.timeZoneLabel')} matches={matchesTimeZone} testID="time-zone" />;
}
