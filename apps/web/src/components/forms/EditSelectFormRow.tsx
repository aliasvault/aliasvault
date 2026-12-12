import { EMPTY_CHOICE_LABEL, getFieldChoices } from '@aliasvault/client/items/fieldRules/FieldOptions';
import React from 'react';
import { useTranslation } from 'react-i18next';

import FormLabel from '@/components/shared/FormLabel';
import Select from '@/components/shared/Select';

type EditSelectFormRowProps = {
  id: string;
  fieldKey: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/**
 * Labeled dropdown of a field with fixed options, showing a dimmed en dash when not set.
 */
const EditSelectFormRow: React.FC<EditSelectFormRowProps> = ({ id, fieldKey, label, value, onChange }) => {
  const { t, i18n } = useTranslation();
  const { choices, selected } = getFieldChoices(fieldKey, value, t, i18n.language);

  return (
    <>
      <FormLabel htmlFor={id}>{label}</FormLabel>
      <Select id={id} value={selected} isPlaceholder={!selected} onChange={e => onChange(e.target.value)}>
        <option value="">{EMPTY_CHOICE_LABEL}</option>
        {choices.map(choice => <option key={choice.value} value={choice.value} className="text-gray-900 dark:text-white">{choice.label}</option>)}
      </Select>
    </>
  );
};

export default EditSelectFormRow;
