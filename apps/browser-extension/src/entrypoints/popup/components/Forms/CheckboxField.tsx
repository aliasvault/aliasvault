import { checkboxValue, isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import React from 'react';

import { SelectCheckbox } from '@/entrypoints/popup/components/SelectionBar';

type CheckboxFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/**
 * Checkbox bound to the value of a checkbox field.
 */
const CheckboxField: React.FC<CheckboxFieldProps> = ({ id, label, value, onChange }) => {
  const checked = isCheckboxChecked(value);
  return (
    <button id={id} type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(checkboxValue(!checked))} className="flex w-full items-center py-2 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
      <SelectCheckbox isSelected={checked} />
      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
    </button>
  );
};

export default CheckboxField;
