import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { JOIN_FOLDER_STEPS, SHARE_FOLDER_STEPS } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import AccountFingerprint from '@/components/settings/AccountFingerprint';
import SettingsPageHeader from '@/components/settings/SettingsPageHeader';
import Card from '@/components/shared/Card';
import PageContent from '@/components/shared/PageContent';
import SectionTitle from '@/components/shared/SectionTitle';
import { usePageTitle } from '@/hooks/usePageTitle';

/**
 * A numbered list of steps.
 */
const Steps: React.FC<{ steps: readonly string[] }> = ({ steps }) => (
  <ol className="space-y-3">
    {steps.map((step, index) => (
      <li key={step} className="flex items-start gap-3">
        <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary-500/20 dark:bg-primary-900/50 text-primary-900 dark:text-primary-300 text-xs font-semibold flex items-center justify-center">{index + 1}</span>
        <span className="text-sm text-gray-700 dark:text-gray-300 pt-0.5">{step}</span>
      </li>
    ))}
  </ol>
);

/**
 * How folder sharing works, with this account's fingerprint to hand out.
 */
const FolderSharing: React.FC = () => {
  const { t } = useTranslation();
  const [ownFingerprint, setOwnFingerprint] = useState<string | null>(null);

  usePageTitle(t('sharing.folderSharingTitle'));

  useEffect(() => {
    void SharingService.ownAccountFingerprint().then(setOwnFingerprint);
  }, []);

  return (
    <>
      <SettingsPageHeader icon="sharing" title={t('sharing.folderSharingTitle')} description={t('sharing.folderSharingIntro')} />

      <PageContent>
        {ownFingerprint && (
          <div className="mx-4 mb-4">
            <h2 className="mb-2 text-sm font-medium text-gray-900 dark:text-white">{t('sharing.yourFingerprint')}</h2>
            <AccountFingerprint id="own-account-fingerprint" code={ownFingerprint} />
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('sharing.yourFingerprintDescription')}</p>
          </div>
        )}
        <Card>
          <SectionTitle>{t('sharing.shareFolderStepsTitle')}</SectionTitle>
          <Steps steps={SHARE_FOLDER_STEPS.map(step => t(step))} />
        </Card>
        <Card>
          <SectionTitle>{t('sharing.joinFolderStepsTitle')}</SectionTitle>
          <Steps steps={JOIN_FOLDER_STEPS.map(step => t(step))} />
        </Card>
      </PageContent>
    </>
  );
};

export default FolderSharing;
