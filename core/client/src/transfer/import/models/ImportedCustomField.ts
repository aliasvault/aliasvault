import { FieldTypes, customFieldType, type FieldType } from '@aliasvault/models/vault';

/**
 * A single custom (user-defined) field value with the metadata of its field definition.
 */
export type ImportedCustomField = {
  DefinitionId: string;
  Label: string;
  Value?: string | null;
  FieldType: FieldType;
  IsMultiValue: boolean;
  IsHidden: boolean;
  EnableHistory: boolean;
  /** Display order weight of the field definition (custom field ordering in the UI). */
  Weight: number;
  /** The applicable item types as a JSON array (e.g. '["Login","Identity"]'); null means all types. */
  ApplicableToTypes?: string | null;
};

/**
 * A section of the source with its custom fields.
 */
export type ImportedCustomFieldSection = {
  Title: string;
  Fields: ImportedCustomField[];
};

/**
 * A single-value custom field, hidden when it is a Hidden or Password field; a retired field type becomes Text.
 * @param label - The field label
 * @param value - The field value
 * @param fieldType - The field type
 * @returns The custom field
 */
export function buildCustomField(label: string, value: string, fieldType: FieldType): ImportedCustomField {
  const type = customFieldType(fieldType);
  return {
    DefinitionId: crypto.randomUUID(),
    Label: label,
    Value: value,
    FieldType: type,
    IsMultiValue: false,
    IsHidden: type === FieldTypes.Hidden || type === FieldTypes.Password,
    EnableHistory: false,
    Weight: 0,
    ApplicableToTypes: null,
  };
}
