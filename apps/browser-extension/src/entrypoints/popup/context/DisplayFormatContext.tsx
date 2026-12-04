import { createDateDisplay, type DateDisplay } from '@aliasvault/client/utilities/DateHelpers';
import { getDeviceTimeZone, resolveDisplayFormat, type DeviceDateConventions, type DisplayFormat, type DisplayFormatSettings } from '@aliasvault/client/utilities/DisplayFormat';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDb } from '@/entrypoints/popup/context/DbContext';

import { logFailure } from '@/utils/Diagnostics';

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
 * Serves the date and time display format of the synced vault settings, re-read whenever the vault is loaded again.
 */
export const DisplayFormatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { sqliteClient } = useDb();
  const [settings, setSettings] = useState<DisplayFormatSettings>(AUTOMATIC_SETTINGS);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setSettings(sqliteClient ? sqliteClient.settings.getDisplayFormatSettings() : AUTOMATIC_SETTINGS);
    } catch (error) {
      logFailure('Reading the date and time settings failed', error);
      setSettings(AUTOMATIC_SETTINGS);
    }
  }, [sqliteClient]);

  // A sync or unlock brings a new client, so the settings are read again.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => {
    const device: DeviceDateConventions = { locales: navigator.languages, timeZone: getDeviceTimeZone() };
    return { format: resolveDisplayFormat(settings, device), automatic: resolveDisplayFormat(AUTOMATIC_SETTINGS, device), settings, refresh };
  }, [settings, refresh]);

  return (
    <DisplayFormatContext.Provider value={value}>
      {children}
    </DisplayFormatContext.Provider>
  );
};

/**
 * The date and time settings with their resolved formats, for the settings page.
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
