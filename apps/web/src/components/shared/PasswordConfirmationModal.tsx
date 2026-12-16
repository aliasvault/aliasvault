import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import FormModal from '@/components/shared/FormModal';
import Icon from '@/components/shared/Icon';
import PasswordConfirmationStep from '@/components/shared/PasswordConfirmationStep';

type PasswordConfirmationModalProps = {
  isOpen: boolean;
  title: string;
  description: string;
  errorMessage?: string;
  onPasswordSubmitted: (password: string) => void;
  onClose: () => void;
};

/**
 * Asks for the master password before a sensitive action.
 */
const PasswordConfirmationModal: React.FC<PasswordConfirmationModalProps> = ({ isOpen, title, description, errorMessage = '', onPasswordSubmitted, onClose }) => {
  const { t } = useTranslation();
  
  const [password, setPassword] = useState('');

  // Start empty every time the modal opens.
  useEffect(() => {
    if (isOpen) {
      setPassword('');
    }
  }, [isOpen]);

  /**
   * Hand the password to the parent.
   */
  const handleConfirm = (): void => {
    if (password.length === 0) {
      return;
    }
    onPasswordSubmitted(password);
    setPassword('');
  };

  /**
   * Close without submitting.
   */
  const handleClose = (): void => {
    setPassword('');
    onClose();
  };

  return (
    <FormModal
      isOpen={isOpen}
      title={title}
      maxWidth="sm"
      confirmText={t('common.confirm')}
      cancelText={t('common.cancel')}
      confirmDisabled={password.length === 0}
      onConfirm={handleConfirm}
      onClose={handleClose}
      closeOnOverlayClick={false}
      submitOnEnter={true}
      icon={(
        <Icon name="lock-closed" className="h-6 w-6 text-primary-600 dark:text-primary-400" />
      )}>
      <PasswordConfirmationStep description={description} value={password} onValueChange={setPassword} errorMessage={errorMessage} />
    </FormModal>
  );
};

export default PasswordConfirmationModal;
