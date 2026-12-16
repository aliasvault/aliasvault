import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

import type { UiIconName } from '@aliasvault/models/icons';

/** The ring and middle icon size per indicator size. */
const SIZES = {
  sm: { ring: 'w-8 h-8', icon: 'w-4 h-4' },
  md: { ring: 'w-12 h-12', icon: 'w-5 h-5' },
  lg: { ring: 'w-16 h-16', icon: 'w-7 h-7' },
} as const;

type RingLoadingIndicatorProps = {
  size?: keyof typeof SIZES;
  icon?: UiIconName;
  label?: string;
  className?: string;
};

/**
 * The spinning ring loader, with an optional icon in the middle and an optional label.
 */
const RingLoadingIndicator: React.FC<RingLoadingIndicatorProps> = ({ size = 'lg', icon, label, className = '' }) => {
  const { t } = useTranslation();
  const sizes = SIZES[size];

  return (
    <div role="status" className={`flex flex-col items-center gap-4 ${className}`}>
      <div className={`relative flex items-center justify-center ${sizes.ring}`}>
        <div className="absolute inset-0 rounded-full border-2 border-gray-200 border-t-primary-500 dark:border-gray-600 dark:border-t-primary-500 animate-spin"></div>
        {icon && <Icon name={icon} className={`${sizes.icon} text-gray-700 dark:text-gray-200`} />}
      </div>
      {label ? <p className="text-sm font-medium text-center text-gray-700 dark:text-gray-300">{label}</p> : <span className="sr-only">{t('common.loading')}</span>}
    </div>
  );
};

export default RingLoadingIndicator;
