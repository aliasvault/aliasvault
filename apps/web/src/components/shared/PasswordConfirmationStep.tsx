import React from 'react';
import { useTranslation } from 'react-i18next';

import AlertMessageError from '@/components/alerts/AlertMessageError';
import PasswordInputField from '@/components/auth/PasswordInputField';

type PasswordConfirmationStepProps = {
  /** The id of the password field. */
  id?: string;
  description: string;
  value: string;
  onValueChange: (value: string) => void;
  errorMessage?: string;
};

/**
 * The master password field that confirms a sensitive action, for a prompt or one step of a wizard.
 */
const PasswordConfirmationStep: React.FC<PasswordConfirmationStepProps> = ({ id = 'password-confirm', description, value, onValueChange, errorMessage = '' }) => {
  const { t } = useTranslation();

  return (
    <div av-enable="true" av-suppress-save="true">
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{description}</p>

      {errorMessage.length > 0 && <AlertMessageError message={errorMessage} hasTopMargin={false} />}

      <div className="mt-4">
        <label htmlFor={id} className="block text-sm font-medium text-gray-900 dark:text-white mb-2">{t('common.password')}</label>
        <PasswordInputField id={id} value={value} onValueChange={onValueChange} placeholder={t('auth.passwordPlaceholder')} autoFocus={true} />
      </div>
    </div>
  );
};

export default PasswordConfirmationStep;
