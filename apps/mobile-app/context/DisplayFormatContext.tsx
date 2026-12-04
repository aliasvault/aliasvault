import { createDateDisplay, type DateDisplay } from '@aliasvault/client/utilities/DateHelpers';
import { resolveDisplayFormat, type DeviceDateConventions, type DisplayFormat, type DisplayFormatSettings } from '@aliasvault/client/utilities/DisplayFormat';
import { useCalendars, useLocales } from 'expo-localization';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import emitter from '@/utils/EventEmitter';

import { useAuth } from '@/context/AuthContext';
import { useDb } from '@/context/DbContext';

/** The settings while no vault is read: every one automatic. */
const AUTOMATIC_SETTINGS: DisplayFormatSettings = { dateFormat: '', timeFormat: '', timeZone: '' };

type DisplayFormatContextType = {
  format: DisplayFormat;
  automatic: DisplayFormat;
  settings: DisplayFormatSettings;
  refresh: () => Promise<void>;
};

const DisplayFormatContext = createContext<DisplayFormatContextType | undefined>(undefined);

/**
 * Serves the date and time display format of the synced vault settings, re-read after every sync and on login.
 */
export const DisplayFormatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { sqliteClient, dbAvailable } = useDb();
  const { isLoggedIn } = useAuth();
  const locales = useLocales();
  const calendars = useCalendars();
  const [settings, setSettings] = useState<DisplayFormatSettings>(AUTOMATIC_SETTINGS);

  const refresh = useCallback(async (): Promise<void> => {
    if (!sqliteClient) {
      return;
    }
    try {
      const stored = await sqliteClient.settings.getDisplayFormatSettings();
      setSettings(current => (isSameSettings(current, stored) ? current : stored));
    } catch {
      // The vault is locked or not loaded yet: keep the settings read last.
    }
  }, [sqliteClient]);

  useEffect(() => {
    const subscription = emitter.addListener('vaultSynced', () => void refresh());
    return (): void => subscription.remove();
  }, [refresh]);

  useEffect(() => {
    if (isLoggedIn) {
      void refresh();
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSettings(AUTOMATIC_SETTINGS);
    }
  }, [isLoggedIn, dbAvailable, refresh]);

  const device = useMemo((): DeviceDateConventions => ({
    locales: locales.map(locale => locale.languageTag),
    uses24HourClock: calendars[0]?.uses24hourClock ?? undefined,
    timeZone: calendars[0]?.timeZone ?? undefined,
  }), [locales, calendars]);

  const value = useMemo(() => ({
    format: resolveDisplayFormat(settings, device),
    automatic: resolveDisplayFormat(AUTOMATIC_SETTINGS, device),
    settings,
    refresh,
  }), [settings, device, refresh]);

  return (
    <DisplayFormatContext.Provider value={value}>
      {children}
    </DisplayFormatContext.Provider>
  );
};

/**
 * The date and time settings with their resolved formats, for the settings screen.
 */
export const useDisplayFormatSettings = (): DisplayFormatContextType => {
  const context = useContext(DisplayFormatContext);
  if (context === undefined) {
    throw new Error('useDisplayFormatSettings must be used within a DisplayFormatProvider');
  }
  return context;
};

/**
 * How dates and times are shown.
 */
export const useDisplayFormat = (): DisplayFormat => useDisplayFormatSettings().format;

/**
 * The date display helpers in the user's display format and language.
 */
export const useDateDisplay = (): DateDisplay => {
  const format = useDisplayFormat();
  const { t } = useTranslation();
  return useMemo(() => createDateDisplay(format, t), [format, t]);
};

/**
 * Whether two stored settings are the same, so a re-read without changes does not re-render every date.
 */
function isSameSettings(a: DisplayFormatSettings, b: DisplayFormatSettings): boolean {
  return a.dateFormat === b.dateFormat && a.timeFormat === b.timeFormat && a.timeZone === b.timeZone;
}
