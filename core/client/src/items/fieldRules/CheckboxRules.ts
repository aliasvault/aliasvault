import { CHECKBOX_CHECKED_VALUE } from '@aliasvault/models/vault';

export { CHECKBOX_CHECKED_VALUE, isCheckboxChecked } from '@aliasvault/models/vault';

/**
 * The value to store for a checkbox field.
 */
export function checkboxValue(checked: boolean): string {
  return checked ? CHECKBOX_CHECKED_VALUE : '';
}
