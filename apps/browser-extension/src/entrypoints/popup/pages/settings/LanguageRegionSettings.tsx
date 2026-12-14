import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import { DateFormats, TimeFormats, dateFormatExample, formatTime, getDeviceTimeZone, getTimeZoneOptions, type DateFormat, type DisplayFormatSettings, type TimeFormat } from '@aliasvault/client/utilities/DisplayFormat';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Select from '@/entrypoints/popup/components/Forms/Select';
import LanguageSwitcher from '@/entrypoints/popup/components/LanguageSwitcher';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useDisplayFormatSettings } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

/** The afternoon time the time format options show, so 24-hour and 12-hour differ. */
const EXAMPLE_TIME = new Date(Date.UTC(2000, 0, 1, 13, 45));

/**
 * Language and region settings page: the app language, and the date format, time format and timezone of the vault.
 */
const LanguageRegionSettings: React.FC = () => {
  const { t } = useTranslation();
  const { setIsInitialLoading } = useLoading();
  const dbContext = useDb();
  const { executeVaultMutationAsync } = useVaultMutate();
  const { format, automatic, settings, refresh } = useDisplayFormatSettings();
  const [values, setValues] = useState<DisplayFormatSettings>(settings);

  useEffect(() => {
    setValues(settings);
  }, [settings]);

  useEffect(() => {
    setIsInitialLoading(false);
  }, [setIsInitialLoading]);

  const timeZones = useMemo(() => getTimeZoneOptions(values.timeZone), [values.timeZone]);

  /**
   * Show the changed setting at once, then write it to the vault and sync.
   */
  const save = useCallback(async (next: Partial<DisplayFormatSettings>, write: () => void): Promise<void> => {
    setValues(current => ({ ...current, ...next }));
    if (!dbContext.sqliteClient) {
      return;
    }
    await executeVaultMutationAsync(async () => write());
    await refresh();
  }, [dbContext.sqliteClient, executeVaultMutationAsync, refresh]);

  /**
   * Save the date format; empty for automatic.
   */
  const changeDateFormat = (dateFormat: DateFormat | ''): Promise<void> => save({ dateFormat }, () => dbContext.sqliteClient!.settings.setDateFormat(dateFormat));

  /**
   * Save the time format; empty for automatic.
   */
  const changeTimeFormat = (timeFormat: TimeFormat | ''): Promise<void> => save({ timeFormat }, () => dbContext.sqliteClient!.settings.setTimeFormat(timeFormat));

  /**
   * Save the timezone; empty for automatic.
   */
  const changeTimeZone = (timeZone: string): Promise<void> => save({ timeZone }, () => dbContext.sqliteClient!.settings.setTimeZone(timeZone));

  /**
   * The label of an automatic option, with an example of what it resolves to.
   */
  const automaticLabel = (example: string): string => `${t('common.automatic')} (${example})`;

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.language} title={t('settings.languageAndRegion')} description={t('settings.languageAndRegionDescription')} />
      <SettingsGroup title={t('settings.language')}>
        <SettingsField description={t('settings.general.appLanguageDescription')}>
          <LanguageSwitcher />
        </SettingsField>
      </SettingsGroup>
      <SettingsGroup title={t('settings.general.dateTimeTitle')}>
        <SettingsField id="date-format" label={t('settings.general.dateFormatLabel')}>
          <Select id="date-format" value={values.dateFormat} onChange={e => changeDateFormat(e.target.value as DateFormat | '')}>
            <option value="">{automaticLabel(dateFormatExample(automatic.dateFormat))}</option>
            {Object.values(DateFormats).map(dateFormat => <option key={dateFormat} value={dateFormat}>{dateFormatExample(dateFormat)}</option>)}
          </Select>
        </SettingsField>
        <SettingsField id="time-format" label={t('settings.general.timeFormatLabel')}>
          <Select id="time-format" value={values.timeFormat} onChange={e => changeTimeFormat(e.target.value as TimeFormat | '')}>
            <option value="">{automaticLabel(formatTime(EXAMPLE_TIME, { ...automatic, timeZone: 'UTC' }))}</option>
            {Object.values(TimeFormats).map(timeFormat => (
              <option key={timeFormat} value={timeFormat}>{formatTime(EXAMPLE_TIME, { ...format, timeFormat, timeZone: 'UTC' })}</option>
            ))}
          </Select>
        </SettingsField>
        <SettingsField id="time-zone" label={t('settings.general.timeZoneLabel')}>
          <Select id="time-zone" value={values.timeZone} onChange={e => changeTimeZone(e.target.value)}>
            <option value="">{automaticLabel(getDeviceTimeZone())}</option>
            {timeZones.map(timeZone => <option key={timeZone.value} value={timeZone.value}>{timeZone.label}</option>)}
          </Select>
        </SettingsField>
      </SettingsGroup>
    </div>
  );
};

export default LanguageRegionSettings;
