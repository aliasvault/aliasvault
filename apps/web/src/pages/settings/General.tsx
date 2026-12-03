import { DateFormats, TimeFormats, formatDate, formatDatePlaceholder, formatTime, getTimeZones, isDateFormat, isTimeFormat, type DisplayFormat } from '@aliasvault/client/utilities/DisplayFormat';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import SettingsPageHeader from '@/components/settings/SettingsPageHeader';
import Card from '@/components/shared/Card';
import FormLabel from '@/components/shared/FormLabel';
import PageContent from '@/components/shared/PageContent';
import SectionTitle from '@/components/shared/SectionTitle';
import Select from '@/components/shared/Select';
import { useDb } from '@/context/DbContext';
import { useDisplayFormatSettings } from '@/context/DisplayFormatContext';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useVaultMutate } from '@/hooks/useVaultMutate';
import { AVAILABLE_LANGUAGES } from '@/i18n/config';
import { changeLanguage } from '@/i18n/i18n';

import type SqliteClient from '@aliasvault/client/database/SqliteClient';

/** The time shown as the example of each time format: 14:30 UTC, shown in UTC. */
const EXAMPLE_TIME = new Date(Date.UTC(2000, 0, 1, 14, 30));

/**
 * The general settings page.
 */
const GeneralSettings: React.FC = () => {
  const { t, i18n } = useTranslation();
  const dbContext = useDb();
  const { executeVaultMutationInBackground } = useVaultMutate();
  const { format, automatic, settings: dateTimeSettings, refresh: refreshDisplayFormat } = useDisplayFormatSettings();

  usePageTitle(t('settings.general.pageTitle'));

  const [autoEmailRefresh, setAutoEmailRefresh] = useState(true);
  const [appLanguage, setAppLanguage] = useState(i18n.language);

  /**
   * Write a vault setting and push it.
   */
  const updateSetting = useCallback(async (key: string, value: string): Promise<void> => {
    await executeVaultMutationInBackground(async () => {
      dbContext.sqliteClient?.settings.updateSetting(key, value);
    });
  }, [dbContext.sqliteClient, executeVaultMutationInBackground]);

  /**
   * Write a date and time setting, show it at once and push it.
   */
  const updateDisplayFormat = (write: (settings: SqliteClient['settings']) => void): void => {
    const client = dbContext.sqliteClient;
    if (!client) {
      return;
    }
    void executeVaultMutationInBackground(async () => {
      write(client.settings);
      await refreshDisplayFormat();
    });
  };

  const today = new Date();
  const datePlaceholder = t('items.birthDatePlaceholder');
  const timeZones = useMemo(() => {
    const zones = getTimeZones();
    return dateTimeSettings.timeZone && !zones.includes(dateTimeSettings.timeZone) ? [...zones, dateTimeSettings.timeZone] : zones;
  }, [dateTimeSettings.timeZone]);

  /**
   * The example time of a time format.
   */
  const exampleTime = (timeFormat: DisplayFormat['timeFormat']): string => formatTime(EXAMPLE_TIME, { ...format, timeFormat, timeZone: 'UTC' });

  useEffect(() => {
    const client = dbContext.sqliteClient;
    if (client) {
      setAutoEmailRefresh(client.settings.getSetting('AutoEmailRefresh', 'True').toLowerCase() === 'true');
    }
  }, [dbContext.sqliteClient]);

  /**
   * Switch the UI language, remembered in the vault and locally.
   */
  const updateAppLanguage = async (code: string): Promise<void> => {
    setAppLanguage(code);
    await changeLanguage(code);
    await updateSetting('AppLanguage', code);
  };

  return (
    <>
      <SettingsPageHeader icon="general" title={t('settings.general.pageTitle')} description={t('settings.general.pageDescription')} />

      <PageContent>
        <Card>
          <SectionTitle className="mb-4">{t('settings.general.appLanguageTitle')}</SectionTitle>
          <div>
            <FormLabel htmlFor="appLanguage">{t('settings.language')}</FormLabel>
            <Select id="appLanguage" value={appLanguage} onChange={e => void updateAppLanguage(e.target.value)}>
              {AVAILABLE_LANGUAGES.map(language => <option key={language.code} value={language.code}>{language.flag} {language.nativeName}</option>)}
            </Select>
            <span className="block mt-2 text-sm text-gray-500 dark:text-gray-400">{t('settings.general.appLanguageDescription')}</span>
          </div>
        </Card>

        <Card className="space-y-5">
          <div>
            <SectionTitle className="mb-2">{t('settings.general.dateTimeTitle')}</SectionTitle>
            <span className="block text-sm text-gray-500 dark:text-gray-400">{t('settings.general.dateTimeDescription')}</span>
          </div>
          <div>
            <FormLabel htmlFor="dateFormat">{t('settings.general.dateFormatLabel')}</FormLabel>
            <Select id="dateFormat" value={dateTimeSettings.dateFormat} onChange={e => updateDisplayFormat(settings => settings.setDateFormat(isDateFormat(e.target.value) ? e.target.value : ''))}>
              <option value="">{t('common.automatic')} ({formatDate(today, { ...format, dateFormat: automatic.dateFormat })})</option>
              {Object.values(DateFormats).map(dateFormat => <option key={dateFormat} value={dateFormat}>{formatDatePlaceholder(dateFormat, datePlaceholder)} ({formatDate(today, { ...format, dateFormat })})</option>)}
            </Select>
          </div>
          <div>
            <FormLabel htmlFor="timeFormat">{t('settings.general.timeFormatLabel')}</FormLabel>
            <Select id="timeFormat" value={dateTimeSettings.timeFormat} onChange={e => updateDisplayFormat(settings => settings.setTimeFormat(isTimeFormat(e.target.value) ? e.target.value : ''))}>
              <option value="">{t('common.automatic')} ({exampleTime(automatic.timeFormat)})</option>
              {Object.values(TimeFormats).map(timeFormat => <option key={timeFormat} value={timeFormat}>{exampleTime(timeFormat)}</option>)}
            </Select>
          </div>
          <div>
            <FormLabel htmlFor="timeZone">{t('settings.general.timeZoneLabel')}</FormLabel>
            <Select id="timeZone" value={dateTimeSettings.timeZone} onChange={e => updateDisplayFormat(settings => settings.setTimeZone(e.target.value))}>
              <option value="">{t('common.automatic')} ({automatic.timeZone})</option>
              {timeZones.map(timeZone => <option key={timeZone} value={timeZone}>{timeZone}</option>)}
            </Select>
          </div>
        </Card>

        <Card>
          <SectionTitle className="mb-4">{t('settings.general.emailSettingsTitle')}</SectionTitle>
          <div className="flex items-center">
            <input id="autoEmailRefresh" type="checkbox" checked={autoEmailRefresh} onChange={(e) => {
              setAutoEmailRefresh(e.target.checked);
              void updateSetting('AutoEmailRefresh', e.target.checked ? 'True' : 'False');
            }} className="w-4 h-4 text-primary-600 bg-gray-100 border-gray-300 rounded focus:ring-primary-500 dark:focus:ring-primary-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600" />
            <label htmlFor="autoEmailRefresh" className="ml-2 text-sm font-medium text-gray-900 dark:text-gray-300">{t('settings.general.autoEmailRefreshLabel')}</label>
          </div>
        </Card>
      </PageContent>
    </>
  );
};

export default GeneralSettings;
