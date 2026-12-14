import { AutofillMatchingMode } from '@aliasvault/client/rust/RustCore';
import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import { formatTime } from '@aliasvault/client/utilities/DisplayFormat';
import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import Select from '@/entrypoints/popup/components/Forms/Select';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { SettingsField, SettingsGroup, SettingsToggleRow } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDisplayFormat } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useDefaultPasswordManagerReminder } from '@/entrypoints/popup/hooks/useDefaultPasswordManagerReminder';

import { getBrowserName } from '@/utils/BrowserName';
import { DefaultPasswordManager } from '@/utils/DefaultPasswordManager';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';

import type { TranslationKey } from '@aliasvault/i18n';
import type { UiIconName } from '@aliasvault/models/icons';

/**
 * The on/off autofill settings.
 */
type ToggleSettings = {
  isGloballyEnabled: boolean;
  totpAutofillEnabled: boolean;
  cardAutofillEnabled: boolean;
  identityAutofillEnabled: boolean;
  popupOnFocus: boolean;
  autoCopyTotpOnAutofill: boolean;
};

/**
 * Autofill settings type.
 */
type AutofillSettingsType = ToggleSettings & {
  disabledUrls: string[];
  temporaryDisabledUrls: Record<string, number>;
}

/**
 * Login save settings type.
 */
type LoginSaveSettingsType = {
  isEnabled: boolean;
  blockedDomains: string[];
}

/**
 * The item types the autofill popup can be turned on or off for, in the order they are listed.
 */
const AUTOFILL_TYPE_ROWS: { key: keyof ToggleSettings; labelKey: TranslationKey; icon: UiIconName; save: (enabled: boolean) => Promise<void> }[] = [
  { key: 'isGloballyEnabled', labelKey: 'itemTypes.login.title', icon: 'key', save: LocalPreferencesService.setGlobalAutofillPopupEnabled },
  { key: 'totpAutofillEnabled', labelKey: 'items.filters.totp', icon: 'clock', save: LocalPreferencesService.setTotpAutofillEnabled },
  { key: 'cardAutofillEnabled', labelKey: 'itemTypes.creditCard.title', icon: 'credit-card', save: LocalPreferencesService.setCardAutofillEnabled },
  { key: 'identityAutofillEnabled', labelKey: 'itemTypes.identity.title', icon: 'identification', save: LocalPreferencesService.setIdentityAutofillEnabled },
];

/**
 * A site in a {@link SiteList}, with an optional note after it.
 */
type SiteListEntry = {
  site: string;
  note?: string;
};

type SiteListProps = {
  title: string;
  description: string;
  entries: SiteListEntry[];
  clearAllLabel: string;
  onRemove: (site: string) => void;
  onClearAll: () => void;
};

/**
 * A collapsible list of the sites a feature is turned off on, each with a remove button.
 */
const SiteList: React.FC<SiteListProps> = ({ title, description, entries, clearAllLabel, onRemove, onClearAll }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="p-4">
      <button onClick={() => setIsOpen(!isOpen)} className="flex items-center justify-between w-full text-left">
        <span className="text-gray-900 dark:text-white">{title} ({entries.length})</span>
        <Icon name="chevron-down" className={`w-5 h-5 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{description}</p>

      {isOpen && (
        <div className="mt-3">
          <ul className="space-y-2">
            {entries.map(({ site, note }) => (
              <li key={`${site}-${note ?? ''}`} className="flex items-center justify-between bg-gray-50 dark:bg-gray-700 rounded-md px-3 py-2">
                <div className="truncate">
                  <span className="text-sm text-gray-900 dark:text-white">{site}</span>
                  {note && <span className="text-xs text-gray-500 dark:text-gray-400 ml-2">({note})</span>}
                </div>
                <button onClick={() => onRemove(site)} className="text-sm text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 ml-2">
                  {t('common.remove')}
                </button>
              </li>
            ))}
          </ul>
          <button
            onClick={onClearAll}
            className="w-full mt-3 px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 rounded-md text-gray-700 dark:text-gray-300 transition-colors text-sm"
          >
            {clearAllLabel}
          </button>
        </div>
      )}
    </div>
  );
};

/**
 * The one-time question to turn off the browser's built-in autofill, shown while the reminder is active.
 */
const BrowserAutofillReminder: React.FC<{ onTurnOff: () => void }> = ({ onTurnOff }) => {
  const { t } = useTranslation();

  return (
    <section id="browser-autofill-reminder" className="p-4 bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 ring-2 ring-primary-400 dark:ring-primary-500">
      <p className="text-gray-900 dark:text-white">{t('settings.browserAutofill.title', { browser: getBrowserName() })}</p>
      <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">{t('settings.browserAutofill.description')}</p>
      <div className="mt-3 flex items-center justify-between gap-4">
        <button type="button" onClick={onTurnOff} className="px-4 py-2 text-sm font-medium text-white bg-primary-500 hover:bg-primary-600 rounded-lg transition-colors">
          {t('settings.browserAutofill.turnOff')}
        </button>
        <button type="button" onClick={() => void DefaultPasswordManager.dismissReminder()} className="text-sm text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors">
          {t('common.dismiss')}
        </button>
      </div>
    </section>
  );
};

/**
 * Autofill settings page component.
 */
const AutofillSettings: React.FC = () => {
  const { t } = useTranslation();
  const displayFormat = useDisplayFormat();
  const { setIsInitialLoading } = useLoading();
  const [isLoaded, setIsLoaded] = useState(false);
  const [settings, setSettings] = useState<AutofillSettingsType>({
    disabledUrls: [],
    temporaryDisabledUrls: {},
    isGloballyEnabled: true,
    totpAutofillEnabled: true,
    cardAutofillEnabled: true,
    identityAutofillEnabled: true,
    popupOnFocus: true,
    autoCopyTotpOnAutofill: true
  });
  const [autofillMatchingMode, setAutofillMatchingMode] = useState<AutofillMatchingMode>(AutofillMatchingMode.DEFAULT);
  const [loginSaveSettings, setLoginSaveSettings] = useState<LoginSaveSettingsType>({
    isEnabled: false,
    blockedDomains: []
  });
  const [isBrowserAutofillOff, setIsBrowserAutofillOff] = useState(false);
  const isReminderShown = useDefaultPasswordManagerReminder();

  /**
   * Load settings.
   */
  const loadSettings = useCallback(async () : Promise<void> => {
    // Load settings using LocalPreferencesService
    const disabledUrls = await LocalPreferencesService.getDisabledSites();
    const temporaryDisabledUrls = await LocalPreferencesService.getTemporaryDisabledSites();
    const isGloballyEnabled = await LocalPreferencesService.getGlobalAutofillPopupEnabled();
    const totpAutofillEnabled = await LocalPreferencesService.getTotpAutofillEnabled();
    const cardAutofillEnabled = await LocalPreferencesService.getCardAutofillEnabled();
    const identityAutofillEnabled = await LocalPreferencesService.getIdentityAutofillEnabled();
    const popupOnFocus = await LocalPreferencesService.getAutofillPopupOnFocus();
    const autoCopyTotpOnAutofill = await LocalPreferencesService.getAutoCopyTotpOnAutofill();

    // Clean up expired temporary disables
    const now = Date.now();
    const cleanedTemporaryDisabledUrls = Object.fromEntries(
      Object.entries(temporaryDisabledUrls).filter(([_, expiry]) => expiry > now)
    );

    if (Object.keys(cleanedTemporaryDisabledUrls).length !== Object.keys(temporaryDisabledUrls).length) {
      await LocalPreferencesService.setTemporaryDisabledSites(cleanedTemporaryDisabledUrls);
    }

    // Load autofill matching mode
    const matchingModeValue = await LocalPreferencesService.getAutofillMatchingMode();
    setAutofillMatchingMode(matchingModeValue);

    // Load login save settings
    const loginSaveEnabled = await LocalPreferencesService.getLoginSaveEnabled();
    const loginSaveBlockedDomains = await LocalPreferencesService.getLoginSaveBlockedDomains();
    setLoginSaveSettings({
      isEnabled: loginSaveEnabled,
      blockedDomains: loginSaveBlockedDomains
    });

    setIsBrowserAutofillOff(await DefaultPasswordManager.isEnabled());
    setSettings({
      disabledUrls,
      temporaryDisabledUrls: cleanedTemporaryDisabledUrls,
      isGloballyEnabled,
      totpAutofillEnabled,
      cardAutofillEnabled,
      identityAutofillEnabled,
      popupOnFocus,
      autoCopyTotpOnAutofill
    });
    setIsLoaded(true);
    setIsInitialLoading(false);
  }, [setIsInitialLoading]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  /**
   * Reset settings.
   */
  const resetSettings = async () : Promise<void> => {
    await LocalPreferencesService.setDisabledSites([]);
    await LocalPreferencesService.setTemporaryDisabledSites({});

    setSettings(prev => ({
      ...prev,
      disabledUrls: [],
      temporaryDisabledUrls: {}
    }));
  };

  /**
   * Flip an on/off setting and store it.
   */
  const toggleSetting = async (key: keyof ToggleSettings, save: (enabled: boolean) => Promise<void>) : Promise<void> => {
    const enabled = !settings[key];
    await save(enabled);
    setSettings(prev => ({ ...prev, [key]: enabled }));
  };

  /**
   * Set autofill matching mode.
   */
  const setAutofillMatchingModeSetting = async (mode: AutofillMatchingMode) : Promise<void> => {
    await LocalPreferencesService.setAutofillMatchingMode(mode);
    setAutofillMatchingMode(mode);
  };

  /**
   * Toggle login save feature. Turning it off also clears the blocked sites, so turning it on again starts fresh.
   */
  const toggleLoginSave = async () : Promise<void> => {
    const newEnabled = !loginSaveSettings.isEnabled;
    await LocalPreferencesService.setLoginSaveEnabled(newEnabled);
    if (!newEnabled) {
      await LocalPreferencesService.setLoginSaveBlockedDomains([]);
    }
    setLoginSaveSettings(prev => ({
      isEnabled: newEnabled,
      blockedDomains: newEnabled ? prev.blockedDomains : []
    }));
  };

  /**
   * Turn off the browser's built-in autofill; must run straight from the click for the permission prompt.
   */
  const turnOffBrowserAutofill = async () : Promise<void> => {
    setIsBrowserAutofillOff(await DefaultPasswordManager.enable());
  };

  /**
   * Hand autofill back to the browser.
   */
  const turnOnBrowserAutofill = async () : Promise<void> => {
    await DefaultPasswordManager.disable();
    setIsBrowserAutofillOff(false);
  };

  /**
   * Remove a domain from the blocked list.
   */
  const removeBlockedDomain = async (domain: string) : Promise<void> => {
    const newBlockedDomains = loginSaveSettings.blockedDomains.filter(d => d !== domain);
    await LocalPreferencesService.setLoginSaveBlockedDomains(newBlockedDomains);
    setLoginSaveSettings(prev => ({
      ...prev,
      blockedDomains: newBlockedDomains
    }));
  };

  /**
   * Clear all blocked domains.
   */
  const clearAllBlockedDomains = async () : Promise<void> => {
    await LocalPreferencesService.setLoginSaveBlockedDomains([]);
    setLoginSaveSettings(prev => ({
      ...prev,
      blockedDomains: []
    }));
  };

  /**
   * Remove a site from the disabled list (permanent or temporary).
   */
  const removeDisabledSite = async (site: string) : Promise<void> => {
    // Remove from permanent disabled list
    const newDisabledUrls = settings.disabledUrls.filter(url => url !== site);
    await LocalPreferencesService.setDisabledSites(newDisabledUrls);

    // Remove from temporary disabled list
    const newTemporaryDisabledUrls = { ...settings.temporaryDisabledUrls };
    delete newTemporaryDisabledUrls[site];
    await LocalPreferencesService.setTemporaryDisabledSites(newTemporaryDisabledUrls);

    setSettings(prev => ({
      ...prev,
      disabledUrls: newDisabledUrls,
      temporaryDisabledUrls: newTemporaryDisabledUrls
    }));
  };

  if (!isLoaded) {
    return null;
  }

  const disabledSites: SiteListEntry[] = [
    ...settings.disabledUrls.map(site => ({ site })),
    ...Object.entries(settings.temporaryDisabledUrls).map(([site, expiry]) => ({ site, note: `${t('settings.temporaryUntil')} ${formatTime(new Date(expiry), displayFormat)}` })),
  ];

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.autofill} title={t('settings.autofillSettings')} />

      {isReminderShown && <BrowserAutofillReminder onTurnOff={turnOffBrowserAutofill} />}

      <SettingsGroup title={t('settings.showAutofillFor')}>
        {AUTOFILL_TYPE_ROWS.map(({ key, labelKey, icon, save }) => (
          <SettingsToggleRow key={key} label={t(labelKey)} icon={icon} checked={settings[key]} onChange={() => toggleSetting(key, save)} />
        ))}
        {disabledSites.length > 0 && (
          <SiteList
            title={t('settings.disabledSites')}
            description={t('settings.disabledSitesDescription')}
            entries={disabledSites}
            clearAllLabel={t('settings.clearAllDisabledSites')}
            onRemove={removeDisabledSite}
            onClearAll={resetSettings}
          />
        )}
      </SettingsGroup>

      <SettingsGroup>
        <SettingsToggleRow
          label={t('settings.autofillPopupAutoOpen')}
          description={t('settings.autofillPopupAutoOpenDescription')}
          checked={settings.popupOnFocus}
          onChange={() => toggleSetting('popupOnFocus', LocalPreferencesService.setAutofillPopupOnFocus)}
        />
        <SettingsToggleRow
          label={t('settings.autoCopyTotpOnAutofill')}
          description={t('settings.autoCopyTotpOnAutofillDescription')}
          checked={settings.autoCopyTotpOnAutofill}
          onChange={() => toggleSetting('autoCopyTotpOnAutofill', LocalPreferencesService.setAutoCopyTotpOnAutofill)}
        />
      </SettingsGroup>

      <SettingsGroup title={t('settings.loginSave.title')}>
        <SettingsToggleRow
          label={t('settings.loginSave.title')}
          description={t('settings.loginSave.description')}
          checked={loginSaveSettings.isEnabled}
          onChange={toggleLoginSave}
        />
        {loginSaveSettings.blockedDomains.length > 0 && (
          <SiteList
            title={t('settings.loginSave.blockedSites')}
            description={t('settings.loginSave.blockedSitesDescription')}
            entries={loginSaveSettings.blockedDomains.map(site => ({ site }))}
            clearAllLabel={t('settings.loginSave.clearAllBlockedSites')}
            onRemove={removeBlockedDomain}
            onClearAll={clearAllBlockedDomains}
          />
        )}
      </SettingsGroup>

      <SettingsGroup title={t('settings.advancedOptions')}>
        <SettingsField id="autofill-matching-mode" label={t('settings.autofillMatchingMode')} description={t('settings.autofillMatchingModeDescription')}>
          <Select id="autofill-matching-mode" value={autofillMatchingMode} onChange={(e) => setAutofillMatchingModeSetting(e.target.value as AutofillMatchingMode)}>
            <option value={AutofillMatchingMode.DEFAULT}>{t('settings.autofillMatchingDefault')}</option>
            <option value={AutofillMatchingMode.URL_SUBDOMAIN}>{t('settings.autofillMatchingUrlSubdomain')}</option>
            <option value={AutofillMatchingMode.URL_EXACT}>{t('settings.autofillMatchingUrlExact')}</option>
          </Select>
        </SettingsField>
        {DefaultPasswordManager.isSupported() && (
          <SettingsToggleRow
            id="browser-autofill-switch"
            label={t('settings.browserAutofill.title', { browser: getBrowserName() })}
            description={t('settings.browserAutofill.description')}
            checked={!isBrowserAutofillOff}
            onChange={isBrowserAutofillOff ? turnOnBrowserAutofill : turnOffBrowserAutofill}
          />
        )}
      </SettingsGroup>
    </div>
  );
};

export default AutofillSettings;
