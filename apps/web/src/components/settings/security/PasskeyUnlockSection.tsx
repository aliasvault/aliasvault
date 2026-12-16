import { apiErrorMessage } from '@aliasvault/client/api/errors/ApiErrorMessage';
import { UnlockMethodType } from '@aliasvault/models/webapi';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import LoadingIndicator from '@/components/loading/LoadingIndicator';
import PasskeyUnlockWizard from '@/components/settings/security/PasskeyUnlockWizard';
import Button from '@/components/shared/Button';
import Card from '@/components/shared/Card';
import Icon from '@/components/shared/Icon';
import StatusPill from '@/components/shared/StatusPill';
import Text from '@/components/shared/Text';
import { useDateDisplay } from '@/context/DisplayFormatContext';
import { useNotifications } from '@/context/NotificationContext';
import { useWebApi } from '@/context/WebApiContext';
import { usePasswordConfirmedAction } from '@/hooks/usePasswordConfirmedAction';
import { PasskeyUnlockService } from '@/utils/PasskeyUnlockService';

import type { UnlockMethodsResponse } from '@aliasvault/models/webapi';

/** How many passkeys one account can enroll (the server enforces it). */
const MAX_PASSKEYS = 5;

/**
 * The passkeys that can unlock the vault next to the master password: list, add and remove.
 */
const PasskeyUnlockSection: React.FC = () => {
  const { t } = useTranslation();
  const webApi = useWebApi();
  const notifications = useNotifications();
  const dates = useDateDisplay();
  const [methods, setMethods] = useState<UnlockMethodsResponse | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [isAdding, setIsAdding] = useState(false);
  const { askPassword, passwordModal } = usePasswordConfirmedAction();

  /**
   * Read the passkeys from the server.
   */
  const loadData = useCallback(async (): Promise<void> => {
    try {
      setMethods(await PasskeyUnlockService.list(webApi));
    } catch (error) {
      notifications.addErrorMessage(apiErrorMessage(error, t, t('common.errors.unknownErrorTryAgain')), true);
      setMethods({ revision: null, passkeysAvailable: false, methods: [] });
    }
  }, [webApi, notifications, t]);

  useEffect(() => void loadData(), [loadData]);

  useEffect(() => {
    if (methods) {
      void PasskeyUnlockService.names(methods.methods).then(setNames);
    }
  }, [methods]);

  /**
   * Show the passkey the wizard added.
   */
  const added = (updated: UnlockMethodsResponse): void => {
    setMethods(updated);
    setIsAdding(false);
    notifications.addSuccessMessage(t('settings.securitySettings.passkeyUnlock.successEnabledMessage'), true);
  };

  /**
   * Remove a passkey from the account once the user confirms with the master password.
   */
  const remove = (id: string, name: string): void => {
    askPassword({
      title: t('settings.securitySettings.passkeyUnlock.removeTitle'),
      description: t('settings.securitySettings.passkeyUnlock.removeDescription', { name }),
      failureMessage: t('common.errors.unknownErrorTryAgain'),
      /**
       * Remove the passkey with the password proof.
       * @param answerChallenge - answers the SRP challenge.
       */
      perform: async answerChallenge => setMethods(await PasskeyUnlockService.remove(webApi, id, answerChallenge)),
      /**
       * The updated list shows the removal.
       */
      onDone: () => {},
    });
  };

  const passkeys = methods?.methods.filter(method => method.type === UnlockMethodType.Passkey && method.id) ?? [];

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <Icon name="user-key-lucide" className="flex-shrink-0 w-5 h-5 text-primary-600 dark:text-primary-400" />
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t('settings.securitySettings.passkeyUnlock.title')}</h3>
        </div>
        {methods && <StatusPill id="passkey-unlock-status" enabled={passkeys.length > 0} size="md" />}
      </div>
      <Text variant="muted" className="mb-4">{t('settings.securitySettings.passkeyUnlock.description')}</Text>

      {!methods ? <LoadingIndicator /> : (
        <>
          {passkeys.length > 0 && (
            <ul id="passkey-unlock-list" className="mb-4 rounded-lg border border-primary-500/30 bg-primary-500/10 divide-y divide-primary-500/20">
              {passkeys.map(passkey => (
                <li key={passkey.id!} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon name="user-key-lucide" className="flex-shrink-0 w-5 h-5 text-primary-600 dark:text-primary-400" />
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 dark:text-white truncate">{names[passkey.id!] ?? t('passkeys.passkey')}</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">{passkey.createdAt && dates.dateTime(passkey.createdAt)}</p>
                    </div>
                  </div>
                  <Button color="danger" onClick={() => remove(passkey.id!, names[passkey.id!] ?? t('passkeys.passkey'))}>{t('common.remove')}</Button>
                </li>
              ))}
            </ul>
          )}

          {!methods.passkeysAvailable ? (
            <Text variant="muted">{t('settings.securitySettings.passkeyUnlock.notAvailable')}</Text>
          ) : passkeys.length === 0 ? (
            <Button id="passkey-unlock-add" color="success" onClick={() => setIsAdding(true)}>{t('settings.securitySettings.passkeyUnlock.setupButton')}</Button>
          ) : passkeys.length < MAX_PASSKEYS && (
            <Button id="passkey-unlock-add" color="outline" onClick={() => setIsAdding(true)}>{t('settings.securitySettings.passkeyUnlock.addAnotherButton')}</Button>
          )}
        </>
      )}

      {isAdding && <PasskeyUnlockWizard existingNames={Object.values(names)} onAdded={added} onClose={() => setIsAdding(false)} />}
      {passwordModal}
    </Card>
  );
};

export default PasskeyUnlockSection;
