import React from 'react';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import PageTitle from '@/entrypoints/popup/components/PageTitle';

import type { UiIconName } from '@aliasvault/models/icons';

type SettingsPageHeaderProps = {
  icon: UiIconName;
  title: string;
  description?: string;
  titleSuffix?: React.ReactNode;
};

/**
 * Header of a settings page: the page icon next to the title, with the description below at full width.
 */
const SettingsPageHeader: React.FC<SettingsPageHeaderProps> = ({ icon, title, description, titleSuffix }) => (
  <div>
    <div className="flex items-center gap-3">
      <span className="flex-shrink-0 flex items-center justify-center w-10 h-10 rounded-xl bg-white border border-gray-200 shadow-sm text-primary-600 dark:bg-gray-800 dark:border-gray-700 dark:text-primary-400">
        <Icon name={icon} className="w-5 h-5" />
      </span>
      <div className="flex items-center gap-2 min-w-0">
        <PageTitle>{title}</PageTitle>
        {titleSuffix}
      </div>
    </div>
    {description && <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{description}</p>}
  </div>
);

export default SettingsPageHeader;
