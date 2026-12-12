import { getSystemField } from '@aliasvault/models/vault';

import { countryName, isCountryField, normalizeCountryValue } from './CountryRules';
import { normalizeCardValue } from './CreditCardRules';

import type { Translate } from './FieldValidation';

/**
 * Label of the empty "not set" choice of a dropdown: an en dash, shown dimmed.
 */
export const EMPTY_CHOICE_LABEL = '\u2013';

/**
 * A choice in the dropdown of a field with options and its label; a stored value outside the options is its own label.
 */
export type FieldChoice = {
  value: string;
  label: string;
};

/**
 * The dropdown choices of a field with options and the selected one.
 */
export function getFieldChoices(fieldKey: string, value: string, t: Translate, language: string): { choices: FieldChoice[]; selected: string } {
  const options = getSystemField(fieldKey)?.Options ?? [];
  const trimmed = (normalizeCardValue(fieldKey, normalizeCountryValue(fieldKey, value)) ?? value).trim();
  const match = options.find(option => option.Value.toLowerCase() === trimmed.toLowerCase());
  const choices: FieldChoice[] = options.map(option => ({ value: option.Value, label: getFieldOptionLabel(fieldKey, option.Value, t, language) ?? option.Value }));
  if (isCountryField(fieldKey)) {
    const collator = new Intl.Collator(language);
    choices.sort((a, b) => collator.compare(a.label, b.label));
  }
  if (trimmed && !match) {
    choices.push({ value: trimmed, label: trimmed });
  }
  return { choices, selected: match?.Value ?? trimmed };
}

/**
 * The label of a stored value of a field with options: its translated label or country name, or null when the field has no
 * options or the value matches none.
 */
export function getFieldOptionLabel(fieldKey: string, value: string, t: Translate, language: string): string | null {
  const trimmed = value.trim();
  if (isCountryField(fieldKey)) {
    return countryName(normalizeCountryValue(fieldKey, trimmed), language);
  }
  const labelKey = getSystemField(fieldKey)?.Options?.find(option => option.Value.toLowerCase() === trimmed.toLowerCase())?.LabelKey;
  return labelKey ? t(labelKey) : null;
}
