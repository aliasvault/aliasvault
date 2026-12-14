import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import { SettingsGroup, SettingsRow } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDb } from '@/entrypoints/popup/context/DbContext';

/**
 * Account security page: server-side account actions, with the username change and account deletion kept apart at the bottom.
 */
const SecuritySettings: React.FC = () => {
  const { t } = useTranslation();
  const dbContext = useDb();
  const navigate = useNavigate();
  const offlineReason = t('common.errors.serverNotAvailable');

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.security} title={t('settings.accountSecurity')} description={t('settings.securitySettings.description')} />

      {dbContext.isOffline && <AlertMessage type="warning" message={offlineReason} />}

      <SettingsGroup>
        <SettingsRow
          id="change-password-button"
          label={t('settings.securitySettings.changeMasterPassword')}
          onClick={() => navigate('/settings/security/change-password')}
          disabled={dbContext.isOffline}
          disabledReason={offlineReason}
          icon={SETTINGS_ICONS.changePassword}
        />
        <SettingsRow
          id="active-sessions-button"
          label={t('settings.securitySettings.activeSessionsTitle')}
          onClick={() => navigate('/settings/security/active-sessions')}
          disabled={dbContext.isOffline}
          disabledReason={offlineReason}
          icon={SETTINGS_ICONS.sessions}
        />
        <SettingsRow
          id="auth-logs-button"
          label={t('settings.securitySettings.recentAuthLogs')}
          onClick={() => navigate('/settings/security/auth-logs')}
          disabled={dbContext.isOffline}
          disabledReason={offlineReason}
          icon="clipboard-list"
        />
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow
          id="change-username-button"
          label={t('settings.securitySettings.changeUsername.title')}
          onClick={() => navigate('/settings/security/change-username')}
          disabled={dbContext.isOffline}
          disabledReason={offlineReason}
          icon={SETTINGS_ICONS.changeUsername}
        />
        <SettingsRow
          id="delete-account-button"
          label={t('settings.securitySettings.deleteAccount.deleteAccount')}
          onClick={() => navigate('/settings/security/delete-account')}
          danger
          disabled={dbContext.isOffline}
          disabledReason={offlineReason}
          icon={SETTINGS_ICONS.deleteAccount}
        />
      </SettingsGroup>
    </div>
  );
};

export default SecuritySettings;
