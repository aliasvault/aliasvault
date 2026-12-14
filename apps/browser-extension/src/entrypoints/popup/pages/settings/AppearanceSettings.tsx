import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import ThemeSwitcher from '@/entrypoints/popup/components/ThemeSwitcher';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';

/**
 * Appearance settings page component.
 */
const AppearanceSettings: React.FC = () => {
  const { t } = useTranslation();
  const { setIsInitialLoading } = useLoading();

  useEffect(() => {
    // Mark initial loading as complete
    setIsInitialLoading(false);
  }, [setIsInitialLoading]);

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.appearance} title={t('settings.appearance')} />
      <SettingsGroup>
        <SettingsField label={t('settings.theme')}>
          <ThemeSwitcher />
        </SettingsField>
      </SettingsGroup>
    </div>
  );
};

export default AppearanceSettings;
