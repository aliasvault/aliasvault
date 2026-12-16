import React from 'react';
import { useTranslation } from 'react-i18next';

import RingLoadingIndicator from '@/components/loading/RingLoadingIndicator';
import FormModal from '@/components/shared/FormModal';

type PasskeyLoginModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

/**
 * Shown while a passkey login runs: the browser asks for the passkey, then the login completes.
 */
const PasskeyLoginModal: React.FC<PasskeyLoginModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();

  return (
    <FormModal
      isOpen={isOpen}
      title={t('auth.loginWithPasskey')}
      maxWidth="sm"
      submitOnEnter={false}
      onClose={onClose}
      footerContent={(
        <button type="button" onClick={onClose} className="inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-white dark:ring-gray-600 dark:hover:bg-gray-600">
          {t('common.cancel')}
        </button>
      )}>
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('auth.loginWithPasskeyPrompt')}</p>
      <RingLoadingIndicator icon="user-key-lucide" label={t('auth.unlockPage.loggingInWithWebAuthn')} className="py-8" />
    </FormModal>
  );
};

export default PasskeyLoginModal;
