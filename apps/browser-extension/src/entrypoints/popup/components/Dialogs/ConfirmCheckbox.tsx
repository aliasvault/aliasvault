import React from 'react';

import { SelectCheckbox } from '@/entrypoints/popup/components/SelectionBar';

type ConfirmCheckboxProps = {
  isChecked: boolean;
  label: string;
  onChange: (isChecked: boolean) => void;
};

/**
 * A statement the user has to tick before a dialog's action becomes available.
 * Other platform implementations: ConfirmCheckbox.tsx (web, mobile).
 */
const ConfirmCheckbox: React.FC<ConfirmCheckboxProps> = ({ isChecked, label, onChange }) => (
  <button type="button" role="checkbox" aria-checked={isChecked} onClick={() => onChange(!isChecked)} className="flex w-full items-start text-left text-sm font-medium text-gray-900 dark:text-white">
    <SelectCheckbox isSelected={isChecked} />
    {label}
  </button>
);

export default ConfirmCheckbox;
