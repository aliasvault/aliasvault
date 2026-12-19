import React from 'react';

import { CheckboxBox } from '@/components/shared/SelectCheckbox';

type CustomFieldLabelProps = {
  htmlFor: string;
  label: string;
  trailing?: React.ReactNode;
  /** Makes the label the toggle of a checkbox field, with the box before it. */
  checkbox?: { checked: boolean; onToggle: () => void };
};

/**
 * Label row of a custom field, with its controls at the end.
 */
const CustomFieldLabel: React.FC<CustomFieldLabelProps> = ({ htmlFor, label, trailing, checkbox }) => {
  return (
    <div className={`flex items-center gap-2 ${checkbox ? '' : 'mb-2'}`}>
      {checkbox ? (
        <button id={htmlFor} type="button" role="checkbox" aria-checked={checkbox.checked} onClick={checkbox.onToggle} className="group/checkbox flex items-center gap-3 py-1 text-left cursor-pointer focus:outline-none">
          <CheckboxBox isSelected={checkbox.checked} />
          <span className="text-sm font-medium text-gray-900 dark:text-white">{label}</span>
        </button>
      ) : (
        <label htmlFor={htmlFor} className="text-sm font-medium text-gray-900 dark:text-white">{label}</label>
      )}
      {trailing && <div className="ml-auto flex items-center">{trailing}</div>}
    </div>
  );
};

export default CustomFieldLabel;
