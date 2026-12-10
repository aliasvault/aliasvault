import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';
import { CheckboxBox } from '@/components/shared/SelectCheckbox';

type CustomFieldLabelProps = {
  htmlFor: string;
  label: string;
  onEdit: () => void;
  onDelete?: () => void;
  /** Makes the label the toggle of a checkbox field, with the box before it. */
  checkbox?: { checked: boolean; onToggle: () => void };
};

/**
 * Label row of a custom field with edit and delete buttons.
 */
const CustomFieldLabel: React.FC<CustomFieldLabelProps> = ({ htmlFor, label, onEdit, onDelete, checkbox }) => {
  const { t } = useTranslation();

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
      <button type="button" onClick={onEdit} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 text-xs" title={t('items.editableFieldLabel.editLabel')}>
        <Icon name="pencil" className="w-3 h-3" />
      </button>
      {onDelete && (
        <button type="button" onClick={onDelete} className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 text-xs" title={t('items.editableFieldLabel.deleteField')}>
          <Icon name="trash" className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};

export default CustomFieldLabel;
