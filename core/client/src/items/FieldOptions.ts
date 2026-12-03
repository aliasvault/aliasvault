import { getSystemField } from '@aliasvault/models/vault';

import type { FieldOption } from '@aliasvault/models/vault';

/**
 * A choice in the dropdown of a field with options; a stored value outside the options has no label key and shows as-is.
 */
export type FieldChoice = {
  value: string;
  labelKey: string | null;
};

/**
 * The dropdown choices of a field with options and the selected one; the stored value matches case-insensitively and stays as an extra choice when it matches no option.
 */
export function getFieldChoices(options: readonly FieldOption[], value: string): { choices: FieldChoice[]; selected: string } {
  const trimmed = value.trim();
  const match = options.find(option => option.Value.toLowerCase() === trimmed.toLowerCase());
  const choices: FieldChoice[] = options.map(option => ({ value: option.Value, labelKey: option.LabelKey }));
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
