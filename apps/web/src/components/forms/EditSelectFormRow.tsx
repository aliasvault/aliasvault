import { getFieldChoices } from '@aliasvault/client/items/fieldRules/FieldOptions';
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
 * Labeled dropdown of a field with fixed options, with an empty first choice for not set.
 */
const EditSelectFormRow: React.FC<EditSelectFormRowProps> = ({ id, fieldKey, label, value, onChange }) => {
  const { t } = useTranslation();
  const { choices, selected } = getFieldChoices(fieldKey, value);

  return (
    <>
      <FormLabel htmlFor={id}>{label}</FormLabel>
      <Select id={id} value={selected} onChange={e => onChange(e.target.value)}>
        <option value="">-</option>
        {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.labelKey ? t(choice.labelKey) : choice.value}</option>)}
      </Select>
    </>
  );
};

export default EditSelectFormRow;
