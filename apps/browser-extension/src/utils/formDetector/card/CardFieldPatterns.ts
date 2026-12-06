import { combineFieldWords, type FieldExclusionPatterns, type FieldPatternEntry, type FieldSignals, uniqueWords } from '@/utils/formDetector/FieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';

/**
 * The fields of a payment card form.
 */
export type CardFieldKey = 'cardholder' | 'number' | 'expiry' | 'expiryMonth' | 'expiryYear' | 'cvv';

/**
 * Type for card field patterns. These patterns are used to detect individual fields in a payment card form.
 */
export type CardFieldPatterns = Record<CardFieldKey, FieldPatternEntry>;

/** The autocomplete token of each card field. */
const CARD_FIELD_SIGNALS: Record<CardFieldKey, FieldSignals> = {
  cardholder: { autocomplete: ['cc-name'] },
  number: { autocomplete: ['cc-number'] },
  expiry: { autocomplete: ['cc-exp'] },
  expiryMonth: { autocomplete: ['cc-exp-month'] },
  expiryYear: { autocomplete: ['cc-exp-year'] },
  cvv: { autocomplete: ['cc-csc'] },
};

/**
 * Card field patterns of all supported languages.
 */
export const CombinedCardFieldPatterns: CardFieldPatterns = combineFieldWords(FORM_LANGUAGES.map(language => language.card.fields), CARD_FIELD_SIGNALS);

/**
 * Words of all supported languages that mark a field as some other kind of card or code, so it is never filled with a payment card.
 */
export const CombinedCardFieldExclusionPatterns: FieldExclusionPatterns = uniqueWords(FORM_LANGUAGES.flatMap(language => language.card.exclusions));
