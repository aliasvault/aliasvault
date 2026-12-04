import { SETTINGS_ICONS, type SettingsIconName } from '@aliasvault/client/settings/SettingsIcons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import H1 from '@/components/shared/H1';
import Icon from '@/components/shared/Icon';

type SettingsPageHeaderProps = {
  icon: SettingsIconName;
  title: string;
  description?: string;
  titleSuffix?: React.ReactNode;
  customActions?: React.ReactNode;
  backTo?: { url: string; label: string };
};

/**
 * Header of a settings page: a labelled back link, then the page icon next to the title and description.
 */
const SettingsPageHeader: React.FC<SettingsPageHeaderProps> = ({ icon, title, description, titleSuffix, customActions, backTo }) => {
  const { t } = useTranslation();
  const back = backTo ?? { url: '/settings', label: t('common.settings') };

  return (
    <div className="px-4 pt-6 mb-4 dark:bg-gray-900">
      <Link to={back.url} id="settingsBackButton" className="inline-flex items-center gap-1 mb-3 -ml-1.5 pl-0.5 pr-2 py-1 rounded-md text-sm font-medium text-gray-500 hover:text-gray-900 hover:bg-gray-200 focus-visible:outline-none focus-visible:text-gray-900 focus-visible:bg-gray-200 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-700 dark:focus-visible:text-white dark:focus-visible:bg-gray-700 transition-colors">
        <Icon name="chevron-left" className="w-4 h-4" />
        {back.label}
      </Link>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 sm:gap-4 min-w-0">
          <span className="flex-shrink-0 flex items-center justify-center w-12 h-12 rounded-xl bg-white border border-gray-200 shadow-sm text-primary-600 dark:bg-gray-800 dark:border-gray-700 dark:text-primary-400">
            <Icon name={SETTINGS_ICONS[icon]} className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <H1>{title}</H1>
              {titleSuffix}
            </div>
            {description && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{description}</p>}
          </div>
        </div>
        {customActions && <div className="flex flex-wrap items-center gap-2">{customActions}</div>}
      </div>
    </div>
  );
};

export default SettingsPageHeader;
