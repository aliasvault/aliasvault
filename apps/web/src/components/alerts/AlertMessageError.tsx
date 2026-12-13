import React from 'react';

import DismissButton from '@/components/alerts/DismissButton';
import Icon from '@/components/shared/Icon';

type AlertMessageErrorProps = {
  message: string;
  hasTopMargin?: boolean;
  onDismiss?: () => void;
};

/**
 * Red alert box.
 */
const AlertMessageError: React.FC<AlertMessageErrorProps> = ({ message, hasTopMargin = true, onDismiss }) => {
  if (!message) {
    return null;
  }
  return (
    <div className={`flex items-start gap-3 p-4 ${hasTopMargin ? 'mt-4' : ''} text-sm text-red-800 rounded-lg bg-red-50 border border-red-300 dark:bg-red-900 dark:text-white dark:border-red-600`} role="alert">
      <Icon name="x-circle" className="shrink-0 w-5 h-5 text-red-600 dark:text-red-300" />
      <div className="flex-1 min-w-0">{message}</div>
      {onDismiss && <DismissButton onClick={onDismiss} />}
    </div>
  );
};

export default AlertMessageError;
