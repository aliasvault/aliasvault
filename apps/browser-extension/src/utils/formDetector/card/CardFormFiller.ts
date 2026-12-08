import { CombinedDateLetters } from '@/utils/formDetector/FieldPatterns';
import { FormFiller, monthOptionTexts } from '@/utils/formDetector/FormFiller';
import type { CardFillData } from '@/utils/types/messaging/CardFill';

import { getCardFields } from './CardFormDetector';
import { type CardFormFields } from './CardFormFields';

/** A four-letter year in an expiry hint, such as "yyyy", in the year letter of any supported language. */
const FOUR_DIGIT_YEAR_HINT = new RegExp(`[${CombinedDateLetters.year}]{4}`);

/** The separator between month and year in an expiry hint, as the "/" of "mm/yy", in the date letters of any supported language. */
const EXPIRY_SEPARATOR_HINT = new RegExp(`[${CombinedDateLetters.month}\\d]\\s*([/\\-.])\\s*[${CombinedDateLetters.year}\\d]`);

/**
 * The value for a combined expiry field.
 */
export function formatExpiry(field: HTMLInputElement, month: string, year: string): string {
  const placeholder = (field.getAttribute('placeholder') ?? '').toLowerCase();
  const maxLength = field.maxLength > 0 ? field.maxLength : null;
  const fourDigitYear = FOUR_DIGIT_YEAR_HINT.test(placeholder) || maxLength === 6 || (maxLength === 7 && !/\s/.test(placeholder));
  const separator = maxLength === 4 || maxLength === 6 ? '' : placeholder.match(EXPIRY_SEPARATOR_HINT)?.[1] ?? '/';
  const spaced = separator !== '' && new RegExp(`\\s\\${separator}\\s`).test(placeholder);
  return `${month}${spaced ? ` ${separator} ` : separator}${fourDigitYear ? year : year.slice(-2)}`;
}

/**
 * The value an expiry year input expects: two digits when the field has room or a hint for only two.
 */
function formatYear(field: HTMLInputElement, year: string): string {
  const placeholder = (field.getAttribute('placeholder') ?? '').trim();
  const twoDigits = field.maxLength === 2 || placeholder.length === 2;
  return twoDigits ? year.slice(-2) : year;
}

/**
 * Fills a payment card form with the card values this frame received.
 */
export class CardFormFiller extends FormFiller<CardFormFields, CardFillData> {
  /**
   * Fill the fields of the form with the given card. A field without a value in `card` is left as it is.
   * @param card The card values this frame received.
   */
  public async fillFields(card: CardFillData): Promise<void> {
    const securityResults = await this.validateFormSecurity();
    const { cardholderField, numberField, expiryField, cvvField } = this.form;

    /**
     * Fill one field when it exists, has a value and passed the security check.
     */
    const fill = (field: HTMLInputElement | null, value: string | undefined, optionTexts?: string[]): void => {
      if (field && value && securityResults.get(field) !== false) {
        this.fillSelectOrInput(field, value, optionTexts);
      }
    };

    fill(cardholderField, card.cardholder);
    fill(numberField, card.number);
    if (card.expiryMonth) {
      fill(expiryField.month, card.expiryMonth, monthOptionTexts(parseInt(card.expiryMonth, 10)));
    }
    if (card.expiryYear && expiryField.year) {
      fill(expiryField.year, formatYear(expiryField.year, card.expiryYear), [card.expiryYear, card.expiryYear.slice(-2)]);
    }
    if (card.expiryMonth && card.expiryYear && expiryField.single) {
      fill(expiryField.single, formatExpiry(expiryField.single, card.expiryMonth, card.expiryYear));
    }
    fill(cvvField, card.cvv);
  }

  /**
   * Get all form fields that will be filled.
   */
  protected getAllFormFields(): HTMLElement[] {
    return getCardFields(this.form);
  }
}
