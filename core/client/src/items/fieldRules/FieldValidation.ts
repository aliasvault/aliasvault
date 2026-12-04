import { FieldTypes } from '@aliasvault/models/vault';

import { normalizeCountryValue } from './CountryRules';
import { cardValueError, normalizeCardValue } from './CreditCardRules';
import { dateValueError, normalizeDateFieldValue } from './DateRules';

import type { DateFormat } from '../../utilities/DisplayFormat';

type FieldValue = string | string[] | undefined;

/**
 * Translates a key with its named placeholders.
 */
export type Translate = (key: string, params?: Record<string, string>) => string;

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
 * Check the fields before saving against the fields custom rules (if any); the result is empty when all can be saved.
 */
export function validateFields(fields: FormFieldToValidate[], dateFormat: DateFormat, t: Translate): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of fields) {
    if (typeof field.value !== 'string') {
      continue;
    }
    const message = field.fieldType === FieldTypes.Date ? dateValueError(field.value, dateFormat, t) : cardValueError(field.key, field.value, t);
    if (message) {
      errors[field.key] = { message, value: field.value };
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
 * A field value as it is stored by the fields custom rules (if any), anything else as-is. Run validateFields first; a value that
 * cannot be read is kept as-is.
 */
export function normalizeFieldValue<T extends FieldValue>(fieldKey: string, fieldType: string, value: T, dateFormat: DateFormat): T {
  if (typeof value !== 'string') {
    return value;
  }
  const normalized = fieldType === FieldTypes.Date ? normalizeDateFieldValue(value, dateFormat) : normalizeCardValue(fieldKey, normalizeCountryValue(fieldKey, value));
  return (normalized ?? value) as T;
}
