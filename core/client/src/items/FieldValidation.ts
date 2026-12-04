import { FieldTypes } from '@aliasvault/models/vault';

import { formatDatePlaceholder, normalizeDateValue, type DateFormat } from '../utilities/DisplayFormat';

type FieldValue = string | string[] | undefined;

/**
 * A field of an item form, as checked before saving.
 */
export type FormFieldToValidate = {
  key: string;
  fieldType: string;
  value: FieldValue;
};

/**
 * Why a field cannot be saved, and the value that was checked.
 */
export type FieldError = {
  message: string;
  value: FieldValue;
};

/**
 * The fields that cannot be saved, by field key, in form order.
 */
export type FieldErrors = Record<string, FieldError>;

/**
 * Check the fields before saving; the result is empty when all can be saved.
 */
export function validateFields(fields: FormFieldToValidate[], dateFormat: DateFormat, t: (key: string, params?: Record<string, string>) => string): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of fields) {
    // Require date fields to be a valid date in the expected date format.
    if (field.fieldType === FieldTypes.Date && typeof field.value === 'string' && normalizeDateValue(field.value, dateFormat) === null) {
      errors[field.key] = { message: t('validation.invalidDate', { format: formatDatePlaceholder(dateFormat, t('items.birthDatePlaceholder')) }), value: field.value };
    }
  }
  return errors;
}

/**
 * The error message of a field, until its value changes.
 */
export function fieldErrorMessage(errors: FieldErrors, key: string, value: FieldValue): string | undefined {
  const error = errors[key];
  return error && error.value === value ? error.message : undefined;
}

/**
 * A field value as it is stored: a date as YYYY-MM-DD, anything else as-is. Run validateFields first; an invalid date is kept as-is.
 */
export function normalizeFieldValue<T extends FieldValue>(fieldType: string, value: T, dateFormat: DateFormat): T {
  if (fieldType === FieldTypes.Date && typeof value === 'string') {
    return (normalizeDateValue(value, dateFormat) ?? value) as T;
  }
  return value;
}
