import React from 'react';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

import type { UiIconName } from '@aliasvault/models/icons';

/** `danger` warns before an action that destroys data; `error` reports something that went wrong. */
export type AlertVariant = 'info' | 'warning' | 'danger' | 'error' | 'success';

interface IAlertProps {
  variant: AlertVariant;
  children: React.ReactNode;
  /** Show the variant's icon in front of the text. */
  icon?: boolean;
  className?: string;
}

/** Surface classes per variant; info and warning use a translucent tint so dark mode does not turn brown. */
const VARIANT_STYLES: Record<AlertVariant, string> = {
  info: 'bg-primary-500/10 border-primary-500/30 text-gray-800 dark:text-gray-200',
  warning: 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-100',
  danger: 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-800 text-red-800 dark:text-red-200',
  error: 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200',
  success: 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200'
};

/** Icon and its color per variant. */
export const VARIANT_ICONS: Record<AlertVariant, { name: UiIconName; className: string }> = {
  info: { name: 'information-circle', className: 'text-primary-600 dark:text-primary-400' },
  warning: { name: 'exclamation', className: 'text-amber-600 dark:text-amber-500' },
  danger: { name: 'exclamation', className: 'text-red-600 dark:text-red-400' },
  error: { name: 'x-circle', className: 'text-red-600 dark:text-red-400' },
  success: { name: 'check-circle', className: 'text-green-600 dark:text-green-400' }
};

/**
 * Reusable alert component with consistent styling
 */
const Alert: React.FC<IAlertProps> = ({ variant, children, icon = false, className = '' }) => (
  <div className={`flex items-start gap-3 p-3 border rounded-lg ${VARIANT_STYLES[variant]} ${className}`}>
    {icon && <Icon name={VARIANT_ICONS[variant].name} className={`flex-shrink-0 w-5 h-5 mt-0.5 ${VARIANT_ICONS[variant].className}`} />}
    <p className="text-sm">
      {children}
    </p>
  </div>
);

export default Alert;
