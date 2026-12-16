import React from 'react';
import { useTranslation } from 'react-i18next';

import ModalActions, { ModalButton } from '@/entrypoints/popup/components/Dialogs/ModalActions';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';
import RingLoadingIndicator from '@/entrypoints/popup/components/RingLoadingIndicator';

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
    <ModalWrapper
      isOpen={isOpen}
      onClose={onClose}
      title={t('auth.loginWithPasskey')}
      footer={(
        <ModalActions>
          <ModalButton variant="secondary" onClick={onClose}>{t('common.cancel')}</ModalButton>
        </ModalActions>
      )}
    >
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('auth.loginWithPasskeyPrompt')}</p>
      <RingLoadingIndicator icon="user-key-lucide" label={t('auth.unlockPage.loggingInWithWebAuthn')} className="py-6" />
    </ModalWrapper>
  );
};

export default PasskeyLoginModal;
