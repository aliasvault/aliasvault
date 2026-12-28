import { SETTINGS_ICONS } from '@aliasvault/client/settings/SettingsIcons';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { JOIN_FOLDER_STEPS, SHARE_FOLDER_STEPS } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SettingsField, SettingsGroup, SettingsSectionTitle } from '@/entrypoints/popup/components/Settings/SettingsMenu';
import SettingsPageHeader from '@/entrypoints/popup/components/Settings/SettingsPageHeader';
import AccountFingerprint from '@/entrypoints/popup/components/Sharing/AccountFingerprint';
import { useLoading } from '@/entrypoints/popup/context/LoadingContext';

/**
 * A titled card with a numbered list of steps.
 */
const Steps: React.FC<{ title: string; steps: readonly string[] }> = ({ title, steps }) => (
  <SettingsGroup title={title}>
    <SettingsField>
      <ol className="space-y-2.5">
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-2.5">
            <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary-500/20 dark:bg-primary-900/50 text-primary-900 dark:text-primary-300 text-xs font-semibold flex items-center justify-center">{index + 1}</span>
            <span className="text-sm text-gray-700 dark:text-gray-300">{step}</span>
          </li>
        ))}
      </ol>
    </SettingsField>
  </SettingsGroup>
);

/**
 * How folder sharing works, with this account's fingerprint to hand out.
 */
const FolderSharingSettings: React.FC = () => {
  const { t } = useTranslation();
  const { setIsInitialLoading } = useLoading();
  const [ownFingerprint, setOwnFingerprint] = useState<string | null>(null);

  useEffect(() => {
    void SharingService.ownAccountFingerprint().then(setOwnFingerprint).finally(() => setIsInitialLoading(false));
  }, [setIsInitialLoading]);

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={SETTINGS_ICONS.sharing} title={t('sharing.folderSharingTitle')} description={t('sharing.folderSharingIntro')} />

      {ownFingerprint && (
        <section>
          <SettingsSectionTitle>{t('sharing.yourFingerprint')}</SettingsSectionTitle>
          <AccountFingerprint id="own-account-fingerprint" code={ownFingerprint} variant="large" />
          <p className="px-1 mt-1.5 text-xs text-gray-500 dark:text-gray-400">{t('sharing.yourFingerprintDescription')}</p>
        </section>
      )}

      <Steps title={t('sharing.shareFolderStepsTitle')} steps={SHARE_FOLDER_STEPS.map(step => t(step))} />
      <Steps title={t('sharing.joinFolderStepsTitle')} steps={JOIN_FOLDER_STEPS.map(step => t(step))} />
    </div>
  );
};

export default FolderSharingSettings;
