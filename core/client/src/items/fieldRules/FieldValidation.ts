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
 * The key the item name error is stored under, next to the field keys (which never start with "item.").
 */
const ITEM_NAME_KEY = 'item.name';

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
 * Check an item form before saving: the name is required and the fields must pass their custom rules (if any). The result is
 * empty when all can be saved.
 */
export function validateItemForm(name: string | null | undefined, fields: FormFieldToValidate[], dateFormat: DateFormat, t: Translate): FieldErrors {
  const errors: FieldErrors = {};
  if (!name?.trim()) {
    errors[ITEM_NAME_KEY] = { message: t('validation.required'), value: name ?? '' };
  }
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
 * The error message of the item name, until it changes.
 */
export function itemNameErrorMessage(errors: FieldErrors, name: string | null | undefined): string | undefined {
  return fieldErrorMessage(errors, ITEM_NAME_KEY, name ?? '');
}

/**
 * A field value as it is stored by the fields custom rules (if any), anything else as-is. Run validateItemForm first; a value that
 * cannot be read is kept as-is.
 */
export function normalizeFieldValue<T extends FieldValue>(fieldKey: string, fieldType: string, value: T, dateFormat: DateFormat): T {
  if (typeof value !== 'string') {
    return value;
  }
  const normalized = fieldType === FieldTypes.Date ? normalizeDateFieldValue(value, dateFormat) : normalizeCardValue(fieldKey, normalizeCountryValue(fieldKey, value));
  return (normalized ?? value) as T;
}
