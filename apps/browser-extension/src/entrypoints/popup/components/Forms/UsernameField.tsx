import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

interface IUsernameFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  onRegenerate: () => void;
  /** Shown instead of the label, such as the login identifier switcher. */
  labelElement?: React.ReactNode;
  /** When set, an X in the label row removes the field. */
  onRemove?: () => void;
}

/**
 * Username field component with regenerate functionality.
 */
const UsernameField: React.FC<IUsernameFieldProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder,
  error,
  onRegenerate,
  labelElement,
  onRemove
}) => {
  const { t } = useTranslation();

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
  }, [onChange]);

  const handleRegenerate = useCallback(() => {
    onRegenerate();
  }, [onRegenerate]);

  return (
    <div className="space-y-2">
      {/* Label */}
      <div className="flex items-center justify-between">
        {labelElement ?? (
          <label htmlFor={id} className="block text-sm font-medium text-gray-900 dark:text-white">
            {label}
          </label>
        )}
        {onRemove && (
          <button type="button" onClick={onRemove} className="w-5 h-5 flex items-center justify-center text-gray-300 hover:text-red-400 dark:text-gray-500 dark:hover:text-red-400 transition-colors" title={t('common.delete')}>
            <Icon name="x" className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Username Input with Button */}
      <div className="flex">
        <div className="relative flex-grow">
          <input
            type="text"
            id={id}
            value={value}
            onChange={handleInputChange}
            placeholder={placeholder}
            className="outline-0 text-sm shadow-sm bg-white border border-gray-300 text-gray-900 sm:text-sm rounded-l-lg block w-full p-2.5 dark:bg-gray-700 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white"
          />
        </div>
        <div className="flex">
          {/* Generate Username Button */}
          <button
            type="button"
            onClick={handleRegenerate}
            className="px-3 text-gray-500 dark:text-white bg-gray-200 hover:bg-gray-300 focus:ring-4 focus:outline-none focus:ring-gray-300 font-medium rounded-r-lg text-sm dark:bg-gray-600 dark:hover:bg-gray-700 dark:focus:ring-gray-800"
            title={t('common.generate')}
          >
            <Icon name="refresh" className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      )}
    </div>
  );
};

export default UsernameField;