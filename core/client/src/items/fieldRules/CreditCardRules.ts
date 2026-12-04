import { FieldKey } from '@aliasvault/models/vault';

import type { Translate } from './FieldValidation';

/**
 * The card fields that hold only digits, and how many digits they take.
 */
const CARD_DIGIT_FIELDS: Record<string, { min: number; max: number }> = {
  [FieldKey.CardNumber]: { min: 12, max: 19 },
  [FieldKey.CardCvv]: { min: 3, max: 4 },
};

/**
 * A card value as it is stored, or null when it cannot be read: the number and CVV as digits only, the expiry month as 01-12 and
 * the expiry year with four digits. Values of other fields are returned as-is.
 */
export function normalizeCardValue(fieldKey: string, value: string): string | null {
  const digits = CARD_DIGIT_FIELDS[fieldKey];
  if (!digits && fieldKey !== FieldKey.CardExpiryMonth && fieldKey !== FieldKey.CardExpiryYear) {
    return value;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (digits) {
    const stripped = trimmed.replace(/[\s-]/g, '');
    return /^\d+$/.test(stripped) && stripped.length >= digits.min && stripped.length <= digits.max ? stripped : null;
  }
  if (fieldKey === FieldKey.CardExpiryMonth) {
    return /^\d{1,2}$/.test(trimmed) && Number(trimmed) >= 1 && Number(trimmed) <= 12 ? trimmed.padStart(2, '0') : null;
  }
  return /^\d{4}$/.test(trimmed) ? trimmed : /^\d{2}$/.test(trimmed) ? `20${trimmed}` : null;
}

/**
 * Why a card value cannot be saved, or null when it can: the number and CVV must be digits only (spaces and dashes between
 * groups allowed), in the length cards use. Other fields always pass.
 */
export function cardValueError(fieldKey: string, value: string, t: Translate): string | null {
  const digits = CARD_DIGIT_FIELDS[fieldKey];
  return digits && normalizeCardValue(fieldKey, value) === null ? t('validation.digitCount', { min: String(digits.min), max: String(digits.max) }) : null;
}

/**
 * Whether a masked card field starts revealed in the item form: the number while it is empty, as payment forms show it while typing.
 */
export function cardValueStartsRevealed(fieldKey: string, value: string): boolean {
  return fieldKey === FieldKey.CardNumber && value.trim() === '';
}

/**
 * A card value as it is shown: the number in groups of four digits, anything else as-is.
 */
export function formatCardValue(fieldKey: string, value: string): string {
  if (fieldKey !== FieldKey.CardNumber) {
    return value;
  }
  const digits = value.replace(/[\s-]/g, '');
  return /^\d+$/.test(digits) ? digits.replace(/(\d{4})(?=\d)/g, '$1 ') : value;
}

/**
 * A card value as it is typed: like formatCardValue, with digits past the longest card number cut off.
 */
export function formatCardInput(fieldKey: string, value: string): string {
  if (fieldKey !== FieldKey.CardNumber) {
    return value;
  }
  const digits = value.replace(/[\s-]/g, '');
  return formatCardValue(fieldKey, /^\d+$/.test(digits) ? digits.slice(0, CARD_DIGIT_FIELDS[fieldKey].max) : value);
}
