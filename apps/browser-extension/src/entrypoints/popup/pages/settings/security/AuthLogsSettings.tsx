import { authEventTypeName } from '@aliasvault/models/webapi';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessage from '@/entrypoints/popup/components/AlertMessage';
import { SettingsField, SettingsGroup } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import { useDateDisplay } from '@/entrypoints/popup/context/DisplayFormatContext';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';
import { useWebApi } from '@/entrypoints/popup/context/WebApiContext';

import type { AuthLogModel } from '@aliasvault/models/webapi';

/**
 * Recent auth logs page which lists the recent authentication attempts on the account.
 */
const AuthLogsSettings: React.FC = () => {
  const { t } = useTranslation();
  const dates = useDateDisplay();
  const webApi = useWebApi();
  const { setIsInitialLoading } = useLoading();

  const [logs, setLogs] = useState<AuthLogModel[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () : Promise<void> => {
    try {
      setLogs(await webApi.getAuthLogs());
      setError(null);
    } catch {
      setError(t('settings.securitySettings.authLogs.failedToLoad'));
    } finally {
      setIsInitialLoading(false);
    }
  }, [webApi, t, setIsInitialLoading]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon="clipboard-list" title={t('settings.securitySettings.recentAuthLogs')} description={t('settings.securitySettings.authLogs.headerText')} />

      {error && <AlertMessage type="error" message={error} />}

      <SettingsGroup>
        {logs.length === 0 && <SettingsField description={t('settings.securitySettings.authLogs.noLogs')} />}
        {logs.map((log, index) => (
          <div key={index} className="px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-medium text-gray-900 dark:text-white break-words">{authEventTypeName(log.eventType)}</p>
              <span className={`shrink-0 text-sm font-semibold ${log.isSuccess ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                {log.isSuccess ? t('settings.securitySettings.authLogs.success') : t('settings.securitySettings.authLogs.failed')}
              </span>
            </div>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {t('settings.securitySettings.authLogs.time')}: {dates.dateTime(log.timestamp)}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t('settings.securitySettings.authLogs.ipAddress')}: {log.ipAddress}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400 break-words">
              {t('settings.securitySettings.authLogs.client')}: {log.client}
            </p>
          </div>
        ))}
      </SettingsGroup>
    </div>
  );
};

export default AuthLogsSettings;
