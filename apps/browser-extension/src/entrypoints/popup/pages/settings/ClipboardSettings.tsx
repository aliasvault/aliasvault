import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Select from '@/entrypoints/popup/components/Forms/Select';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';

import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import { sendMessage } from '@/utils/messaging/ExtensionMessaging';

/**
 * Clipboard settings page component.
 */
const ClipboardSettings: React.FC = () => {
  const { t } = useTranslation();
  const { setIsInitialLoading } = useLoading();
  const [clipboardTimeout, setClipboardTimeout] = useState<number>(10);

  useEffect(() => {
    /**
     * Load clipboard settings.
     */
    const loadSettings = async () : Promise<void> => {
      // Load clipboard clear timeout
      const timeout = await LocalPreferencesService.getClipboardClearTimeout();
      setClipboardTimeout(timeout);
      setIsInitialLoading(false);
    };

    loadSettings();
  }, [setIsInitialLoading]);

  /**
   * Set clipboard clear timeout.
   */
  const setClipboardClearTimeout = async (timeout: number) : Promise<void> => {
    await LocalPreferencesService.setClipboardClearTimeout(timeout);
    await sendMessage('CLIPBOARD_SET_CLEAR_TIMEOUT', timeout);
    setClipboardTimeout(timeout);
  };

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.clipboard} title={t('settings.clipboardClear')} description={t('settings.clipboardClearDescription')} />
      <SettingsGroup>
        <SettingsField>
          <Select aria-label={t('settings.clipboardClearTimeout')} value={clipboardTimeout} onChange={(e) => setClipboardClearTimeout(Number(e.target.value))}>
            <option value="0">{t('settings.clipboardClearDisabled')}</option>
            <option value="5">{t('settings.clipboardClear5Seconds')}</option>
            <option value="10">{t('settings.clipboardClear10Seconds')}</option>
            <option value="15">{t('settings.clipboardClear15Seconds')}</option>
          </Select>
        </SettingsField>
      </SettingsGroup>
    </div>
  );
};

export default ClipboardSettings;
