import { EMPTY_CHOICE_LABEL, getFieldChoices } from '@aliasvault/client/items/fieldRules/FieldOptions';
import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

type SelectFieldProps = {
  id: string;
  fieldKey: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/**
 * Labeled dropdown of a field with fixed options, showing a dimmed en dash when not set; it has its own chevron so the text lines up with the text inputs.
 */
const SelectField: React.FC<SelectFieldProps> = ({ id, fieldKey, label, value, onChange }) => {
  const { t, i18n } = useTranslation();
  const { choices, selected } = getFieldChoices(fieldKey, value, t, i18n.language);

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
      <div className="relative mt-1">
        <select id={id} value={selected} onChange={e => onChange(e.target.value)} className={`appearance-none block text-sm w-full rounded-lg shadow-sm border border-gray-300 dark:border-gray-600 ${selected ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'} focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 py-2 pl-3 pr-9`}>
          <option value="">{EMPTY_CHOICE_LABEL}</option>
          {choices.map(choice => <option key={choice.value} value={choice.value} className="text-gray-900 dark:text-white">{choice.label}</option>)}
        </select>
        <Icon name="chevron-down" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 dark:text-gray-400" />
      </div>
    </div>
  );
};

export default SelectField;
