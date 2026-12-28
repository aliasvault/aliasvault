import React from 'react';

import { CheckboxBox } from '@/components/shared/SelectCheckbox';

type ConfirmCheckboxProps = {
  isChecked: boolean;
  label: string;
  onChange: (isChecked: boolean) => void;
};

/**
 * A statement the user has to tick before a dialog's action becomes available.
 * Other platform implementations: ConfirmCheckbox.tsx (browser extension, mobile).
 */
const ConfirmCheckbox: React.FC<ConfirmCheckboxProps> = ({ isChecked, label, onChange }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={isChecked}
    onClick={() => onChange(!isChecked)}
    onKeyDown={event => {
      // Enter ticks the box only, it does not confirm the dialog.
      if (event.key === 'Enter') {
        event.stopPropagation();
      }
    }}
    className="group/checkbox flex w-full items-start gap-3 text-left text-sm font-medium text-gray-900 focus:outline-none dark:text-white">
    <CheckboxBox isSelected={isChecked} />
    {label}
  </button>
);

export default ConfirmCheckbox;
