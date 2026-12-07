import React from 'react';
import { useTranslation } from 'react-i18next';

import type { LoginIdentifierMode } from '@aliasvault/client/items/LoginIdentifierFields';

type LoginIdentifierSwitcherProps = {
  active: LoginIdentifierMode;
  onSelect: (mode: LoginIdentifierMode) => void;
};

const MODES: { mode: LoginIdentifierMode; labelKey: 'common.username' | 'common.email' | 'common.alias' }[] = [
  { mode: 'username', labelKey: 'common.username' },
  { mode: 'email', labelKey: 'common.email' },
  { mode: 'alias', labelKey: 'common.alias' },
];

/**
 * The "Username / Email / Alias" label row of a login's one identifier field, which picks the field the login is known by.
 */
const LoginIdentifierSwitcher: React.FC<LoginIdentifierSwitcherProps> = ({ active, onSelect }) => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center">
      {MODES.map(({ mode, labelKey }, index) => (
        <React.Fragment key={mode}>
          {index > 0 && <span className="mx-2 text-gray-400 dark:text-gray-500">/</span>}
          <button type="button" id={`login-identifier-${mode}`} disabled={mode === active} className={mode === active ? 'text-sm font-medium text-primary-600 dark:text-primary-400' : 'text-sm font-medium text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-400 cursor-pointer transition-colors'} onClick={() => onSelect(mode)}>
            {t(labelKey)}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};

export default LoginIdentifierSwitcher;
