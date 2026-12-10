import React from 'react';

import { CheckboxBox } from '@/components/shared/SelectCheckbox';

type EditCheckboxFormRowProps = {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/**
 * Checkbox with its label beside it.
 */
const EditCheckboxFormRow: React.FC<EditCheckboxFormRowProps> = ({ id, label, checked, onChange }) => (
  <button id={id} type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} className="group/checkbox flex w-full items-center gap-3 py-2 text-left cursor-pointer focus:outline-none">
    <CheckboxBox isSelected={checked} />
    <span className="text-sm font-medium text-gray-900 dark:text-white">{label}</span>
  </button>
);

export default EditCheckboxFormRow;
