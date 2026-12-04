import { DateFormats, TimeFormats, formatDate, formatDatePlaceholder, formatTime, getDeviceTimeZone, getTimeZones, type DateFormat, type DisplayFormatSettings, type TimeFormat } from '@aliasvault/client/utilities/DisplayFormat';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Select from '@/entrypoints/popup/components/Forms/Select';
import PageTitle from '@/entrypoints/popup/components/PageTitle';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useDisplayFormatSettings } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useVaultMutate } from '@/entrypoints/popup/hooks/useVaultMutate';

/** The afternoon time the time format options show, so 24-hour and 12-hour differ. */
const EXAMPLE_TIME = new Date(Date.UTC(2000, 0, 1, 13, 45));

/**
 * Date and time settings page: the date format, time format and timezone of the vault.
 */
const DateTimeSettings: React.FC = () => {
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

  const today = useMemo(() => new Date(), []);
  const timeZones = useMemo(() => {
    const zones = getTimeZones();
    return values.timeZone && !zones.includes(values.timeZone) ? [values.timeZone, ...zones] : zones;
  }, [values.timeZone]);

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
      <PageTitle>{t('settings.general.dateTimeTitle')}</PageTitle>
      <section>
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
          <div className="p-4 space-y-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">{t('settings.general.dateTimeDescription')}</p>
            <div>
              <label htmlFor="date-format" className="block font-medium text-gray-900 dark:text-white mb-2">{t('settings.general.dateFormatLabel')}</label>
              <Select id="date-format" value={values.dateFormat} onChange={e => changeDateFormat(e.target.value as DateFormat | '')}>
                <option value="">{automaticLabel(formatDate(today, automatic))}</option>
                {Object.values(DateFormats).map(dateFormat => (
                  <option key={dateFormat} value={dateFormat}>
                    {formatDatePlaceholder(dateFormat, t('items.birthDatePlaceholder'))} ({formatDate(today, { ...format, dateFormat })})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="time-format" className="block font-medium text-gray-900 dark:text-white mb-2">{t('settings.general.timeFormatLabel')}</label>
              <Select id="time-format" value={values.timeFormat} onChange={e => changeTimeFormat(e.target.value as TimeFormat | '')}>
                <option value="">{automaticLabel(formatTime(EXAMPLE_TIME, { ...automatic, timeZone: 'UTC' }))}</option>
                {Object.values(TimeFormats).map(timeFormat => (
                  <option key={timeFormat} value={timeFormat}>{formatTime(EXAMPLE_TIME, { ...format, timeFormat, timeZone: 'UTC' })}</option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="time-zone" className="block font-medium text-gray-900 dark:text-white mb-2">{t('settings.general.timeZoneLabel')}</label>
              <Select id="time-zone" value={values.timeZone} onChange={e => changeTimeZone(e.target.value)}>
                <option value="">{automaticLabel(getDeviceTimeZone())}</option>
                {timeZones.map(timeZone => <option key={timeZone} value={timeZone}>{timeZone}</option>)}
              </Select>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default DateTimeSettings;
