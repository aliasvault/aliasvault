import { getFieldChoices } from '@aliasvault/client/items/FieldOptions';
import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

import type { FieldOption } from '@aliasvault/models/vault';

type SelectFieldProps = {
  id: string;
  label: string;
  value: string;
  options: readonly FieldOption[];
  onChange: (value: string) => void;
};

/**
 * Labeled dropdown of a field with fixed options, with an empty first choice for not set; it has its own chevron so the text lines up with the text inputs.
 */
const SelectField: React.FC<SelectFieldProps> = ({ id, label, value, options, onChange }) => {
  const { t } = useTranslation();
  const { choices, selected } = getFieldChoices(options, value);

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
      <div className="relative mt-1">
        <select id={id} value={selected} onChange={e => onChange(e.target.value)} className="appearance-none block text-sm w-full rounded-lg shadow-sm border border-gray-300 dark:border-gray-600 text-gray-900 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white py-2 pl-3 pr-9">
          <option value="">-</option>
          {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.labelKey ? t(choice.labelKey) : choice.value}</option>)}
        </select>
        <Icon name="chevron-down" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 dark:text-gray-400" />
      </div>
    </div>
  );
};

export default SelectField;
