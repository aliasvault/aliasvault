import { getSystemField } from '@aliasvault/models/vault';

import { normalizeCardValue } from './CreditCardRules';

/**
 * A choice in the dropdown of a field with options; a stored value outside the options has no label key and shows as-is.
 */
export type FieldChoice = {
  value: string;
  labelKey: string | null;
};

/**
 * The dropdown choices of a field with options and the selected one; the stored value matches case-insensitively once normalized
 * (a month 1 selects 01) and stays as an extra choice when it matches no option.
 */
export function getFieldChoices(fieldKey: string, value: string): { choices: FieldChoice[]; selected: string } {
  const options = getSystemField(fieldKey)?.Options ?? [];
  const trimmed = (normalizeCardValue(fieldKey, value) ?? value).trim();
  const match = options.find(option => option.Value.toLowerCase() === trimmed.toLowerCase());
  const choices: FieldChoice[] = options.map(option => ({ value: option.Value, labelKey: option.LabelKey ?? null }));
  if (trimmed && !match) {
    choices.push({ value: trimmed, labelKey: null });
  }
  return { choices, selected: match?.Value ?? trimmed };
}

/**
 * The translation key of a stored value of a field with options, or null when the field has no options or the value matches none.
 */
export function getFieldOptionLabelKey(fieldKey: string, value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  return getSystemField(fieldKey)?.Options?.find(option => option.Value.toLowerCase() === trimmed)?.LabelKey ?? null;
}
