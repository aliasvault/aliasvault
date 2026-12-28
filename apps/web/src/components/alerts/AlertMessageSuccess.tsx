import React from 'react';

import DismissButton from '@/components/alerts/DismissButton';
import Icon from '@/components/shared/Icon';
import type { NotificationLink } from '@/context/NotificationContext';

type AlertMessageSuccessProps = {
  message: React.ReactNode;
  link?: NotificationLink;
  onDismiss?: () => void;
};

/**
 * Green alert box.
 */
const AlertMessageSuccess: React.FC<AlertMessageSuccessProps> = ({ message, link, onDismiss }) => {
  if (!message) {
    return null;
  }
  const text = typeof message === 'string' ? message : '';
  const at = link ? text.lastIndexOf(link.text) : -1;
  return (
    <div className="flex items-start gap-3 p-4 mb-4 text-sm text-green-800 rounded-lg bg-green-50 border border-green-300 dark:bg-green-900 dark:text-white dark:border-green-600" role="alert">
      <Icon name="check-circle" className="shrink-0 w-5 h-5 text-green-600 dark:text-green-300" />
      <div className="flex-1 min-w-0">
        {link && at >= 0 ? (
          <>
            {text.slice(0, at)}
            <button type="button" onClick={link.onClick} className="font-medium underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 rounded">
              {link.text}
            </button>
            {text.slice(at + link.text.length)}
          </>
        ) : message}
      </div>
      {onDismiss && <DismissButton onClick={onDismiss} />}
    </div>
  );
};

export default AlertMessageSuccess;
