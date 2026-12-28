import React from 'react';
import { useTranslation } from 'react-i18next';

type IdentityEmailSuggestionsProps = {
  emails: string[];
  onSelect: (email: string) => void;
};

/**
 * The emails of the user's most used identities as pills under an empty login email field, styled like the name suggestions.
 */
const IdentityEmailSuggestions: React.FC<IdentityEmailSuggestionsProps> = ({ emails, onSelect }) => {
  const { t } = useTranslation();

  if (emails.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-1 mt-1.5" aria-label={t('common.suggestions.title')}>
      {emails.map(email => (
        <button
          key={email}
          type="button"
          onClick={() => onSelect(email)}
          title={`${t('common.suggestions.title')}: ${email}`}
          className="max-w-full truncate px-2 py-0.5 text-xs rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-primary-500/20 dark:hover:bg-primary-900/40 hover:text-primary-900 dark:hover:text-primary-300 transition-colors"
        >
          {email}
        </button>
      ))}
    </div>
  );
};

export default IdentityEmailSuggestions;
