import React, { useEffect, useRef } from 'react';

import { type AlertVariant, VARIANT_ICONS } from '@/entrypoints/popup/components/Alert';
import Icon from '@/entrypoints/popup/components/Icons/Icon';

export type AlertType = AlertVariant;

interface IAlertMessageProps {
  type: AlertType;
  message: React.ReactNode;
  className?: string;
}

/**
 * Alert message component for displaying error, success, warning, or info messages.
 * @param props - The component props.
 * @param props.type - The type of alert (error, success, warning, info).
 * @param props.message - The message to display.
 * @param props.className - Optional additional CSS classes.
 * @returns The rendered alert message component.
 */
const AlertMessage: React.FC<IAlertMessageProps> = ({ type, message, className = '' }) => {
  const alertRef = useRef<HTMLDivElement>(null);
  // Elements are new on every render, so only a plain text message counts as changed.
  const messageText = typeof message === 'string' ? message : null;

  // A message that appears outside the visible part of a scrolled page would otherwise go unnoticed.
  useEffect(() => {
    alertRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [messageText]);

  /**
   * Get the appropriate CSS classes based on alert type.
   * @returns CSS class string.
   */
  const getAlertClasses = (): string => {
    const baseClasses = 'flex items-start gap-2 p-3 border rounded-md text-sm';

    switch (type) {
      case 'danger':
      case 'error':
        return `${baseClasses} bg-red-100 dark:bg-red-900/30 border-red-300 dark:border-red-700 text-red-800 dark:text-red-300`;
      case 'success':
        return `${baseClasses} bg-green-100 dark:bg-green-900/30 border-green-300 dark:border-green-700 text-green-800 dark:text-green-300`;
      case 'warning':
        return `${baseClasses} bg-amber-100 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-100`;
      case 'info':
        return `${baseClasses} bg-primary-500/10 border-primary-500/30 text-gray-800 dark:text-gray-200`;
      default:
        return baseClasses;
    }
  };

  return (
    <div ref={alertRef} className={`${getAlertClasses()} scroll-mt-16 ${className}`}>
      <Icon name={VARIANT_ICONS[type].name} className={`shrink-0 w-5 h-5 ${VARIANT_ICONS[type].className}`} />
      <div className="flex-1 min-w-0">{message}</div>
    </div>
  );
};

export default AlertMessage;
