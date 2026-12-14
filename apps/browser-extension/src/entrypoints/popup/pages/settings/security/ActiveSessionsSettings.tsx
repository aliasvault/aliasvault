import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import ConfirmDeleteModal from '@/entrypoints/popup/components/Dialogs/ConfirmDeleteModal';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDateDisplay } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';

import type { RefreshToken } from '@aliasvault/models/webapi';

/**
 * Active sessions page which lists the devices that are currently logged in and allows revoking them.
 */
const ActiveSessionsSettings: React.FC = () => {
  const { t } = useTranslation();
  const dates = useDateDisplay();
  const webApi = useWebApi();
  const { setIsInitialLoading } = useLoading();

  const [sessions, setSessions] = useState<RefreshToken[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<RefreshToken | null>(null);

  const loadSessions = useCallback(async () : Promise<void> => {
    try {
      setSessions(await webApi.getActiveSessions());
      setError(null);
    } catch {
      setError(t('settings.securitySettings.activeSessions.failedToLoad'));
    } finally {
      setIsInitialLoading(false);
    }
  }, [webApi, t, setIsInitialLoading]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  /**
   * Revoke the session the confirmation dialog is about.
   */
  const handleRevoke = async () : Promise<void> => {
    const session = pendingRevoke;
    setPendingRevoke(null);

    if (!session) {
      return;
    }

    setError(null);
    setNotice(null);

    try {
      await webApi.revokeSession(session.id);
      setNotice(t('settings.securitySettings.activeSessions.sessionRevoked'));
    } catch {
      setError(t('settings.securitySettings.activeSessions.failedToRevoke'));
    }

    await loadSessions();
  };

  return (
    <>
      <ConfirmDeleteModal
        isOpen={pendingRevoke !== null}
        onClose={() => setPendingRevoke(null)}
        onConfirm={handleRevoke}
        title={t('settings.securitySettings.activeSessions.revokeSession')}
        message={t('settings.securitySettings.activeSessions.revokeConfirmation')}
        confirmText={t('settings.securitySettings.activeSessions.revoke')}
      />

      <div className="space-y-6">
        <SettingsPageHeader icon={SETTINGS_ICONS.sessions} title={t('settings.securitySettings.activeSessionsTitle')} description={t('settings.securitySettings.activeSessions.headerText')} />

        {error && <AlertMessage type="error" message={error} />}
        {notice && <AlertMessage type="success" message={notice} />}

        <SettingsGroup>
          {sessions.length === 0 && <SettingsField description={t('settings.securitySettings.activeSessions.noSessions')} />}
          {sessions.map((session) => (
            <div key={session.id} className="px-4 py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-gray-900 dark:text-white break-words">{session.deviceIdentifier}</p>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  {t('settings.securitySettings.activeSessions.lastActive')}: {dates.dateTime(session.createdAt)}
                </p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {t('settings.securitySettings.activeSessions.expires')}: {dates.dateTime(session.expireDate)}
                </p>
              </div>
              <button
                onClick={() => setPendingRevoke(session)}
                className="shrink-0 px-3 py-1.5 text-sm bg-red-100 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/50 text-red-700 dark:text-red-300 rounded-md transition-colors"
              >
                {t('settings.securitySettings.activeSessions.revoke')}
              </button>
            </div>
          ))}
        </SettingsGroup>
      </div>
    </>
  );
};

export default ActiveSessionsSettings;
