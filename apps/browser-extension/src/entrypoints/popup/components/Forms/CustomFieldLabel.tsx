import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { SelectCheckbox } from '@/entrypoints/popup/components/SelectionBar';

type CustomFieldLabelProps = {
  htmlFor: string;
  label: string;
  onEdit: () => void;
  onDelete?: () => void;
  /** Makes the label the toggle of a checkbox field, with the box before it. */
  checkbox?: { checked: boolean; onToggle: () => void };
}

/**
 * Label row for a custom field with edit and delete buttons.
 * Editing opens the custom field modal so both the label and the type can be changed.
 */
const CustomFieldLabel: React.FC<CustomFieldLabelProps> = ({
  htmlFor,
  label,
  onEdit,
  onDelete,
  checkbox
}) => {
  const { t } = useTranslation();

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
      <button
        type="button"
        onClick={onEdit}
        className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 text-xs"
        title={t('itemTypes.editCustomField')}
      >
        <Icon name="pencil" className="w-3 h-3" />
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 text-xs"
          title={t('itemTypes.deleteCustomField')}
        >
          <Icon name="trash" className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};

export default CustomFieldLabel;
