import React from 'react';

import { SelectCheckbox } from '@/entrypoints/popup/components/SelectionBar';

type CustomFieldLabelProps = {
  htmlFor: string;
  label: string;
  trailing?: React.ReactNode;
  /** Makes the label the toggle of a checkbox field, with the box before it. */
  checkbox?: { checked: boolean; onToggle: () => void };
}

/**
 * Label row for a custom field, with its controls at the end.
 */
const CustomFieldLabel: React.FC<CustomFieldLabelProps> = ({
  htmlFor,
  label,
  trailing,
  checkbox
}) => {
  return (
    <div className={`flex items-center gap-2 ${checkbox ? '' : 'mb-2'}`}>
      {checkbox ? (
        <button id={htmlFor} type="button" role="checkbox" aria-checked={checkbox.checked} onClick={checkbox.onToggle} className="flex items-center py-1 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded">
          <SelectCheckbox isSelected={checkbox.checked} />
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
        </button>
      ) : (
        <label htmlFor={htmlFor} className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {label}
        </label>
      )}
      {trailing && <div className="ml-auto flex items-center">{trailing}</div>}
    </div>
  );
};

export default CustomFieldLabel;
