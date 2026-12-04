import { formatDatePlaceholder, normalizeDateValue, type DateFormat } from '../../utilities/DisplayFormat';

import type { Translate } from './FieldValidation';

/**
 * Why a date field value cannot be saved, or null when it can: it must be a date in the user's date format.
 */
export function dateValueError(value: string, dateFormat: DateFormat, t: Translate): string | null {
  return normalizeDateValue(value, dateFormat) === null ? t('validation.invalidDate', { format: formatDatePlaceholder(dateFormat, t('items.birthDatePlaceholder')) }) : null;
}

/**
 * A date field value as it is stored (YYYY-MM-DD), or null when it is not a date in the user's date format.
 */
export function normalizeDateFieldValue(value: string, dateFormat: DateFormat): string | null {
  return normalizeDateValue(value, dateFormat);
}
