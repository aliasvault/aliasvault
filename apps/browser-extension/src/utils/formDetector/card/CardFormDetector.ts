import { devLog } from '@/utils/devLogger/DevLogger';
import { describeElement } from '@/utils/formDetector/FieldDescription';
import { CombinedFieldExclusionPatterns, type FieldPatternEntry } from '@/utils/formDetector/FieldPatterns';
import { FormDetector } from '@/utils/formDetector/FormDetector';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';

import { CombinedCardFieldExclusionPatterns, CombinedCardFieldPatterns } from './CardFieldPatterns';
import { type CardFormFields } from './CardFormFields';

/** Input types a card number, CVV or expiry input can have. */
const CARD_INPUT_TYPES = ['text', 'tel', 'number'];

/** Each card field entry with the input types it is searched in, for the quick check on the clicked field. */
const CARD_FIELD_ENTRIES: [FieldPatternEntry, string[]][] = [
  [CombinedCardFieldPatterns.cvv, [...CARD_INPUT_TYPES, 'password']],
  [CombinedCardFieldPatterns.expiryMonth, [...CARD_INPUT_TYPES, 'select']],
  [CombinedCardFieldPatterns.expiryYear, [...CARD_INPUT_TYPES, 'select']],
  [CombinedCardFieldPatterns.expiry, ['text', 'tel']],
  [CombinedCardFieldPatterns.number, CARD_INPUT_TYPES],
  [CombinedCardFieldPatterns.cardholder, ['text']],
];

/**
 * The card fields found in a form, in fill order.
 */
export function getCardFields(form: CardFormFields | null): HTMLInputElement[] {
  if (!form) {
    return [];
  }
  return [form.cardholderField, form.numberField, form.expiryField.month, form.expiryField.year, form.expiryField.single, form.cvvField]
    .filter((field): field is HTMLInputElement => field !== null);
}

/**
 * Detects payment card forms.
 */
export class CardFormDetector extends FormDetector<CardFormFields> {
  protected readonly fieldType = DetectedFieldType.Card;

  protected readonly explicitAutocompleteTokens = CARD_FIELD_ENTRIES.flatMap(([entry]) => entry.autocomplete ?? []);

  protected override readonly exclusionPatterns = [...CombinedFieldExclusionPatterns, ...CombinedCardFieldExclusionPatterns];

  /**
   * Whether the form is a payment card form: it has a card number field, or a field named by a card autocomplete token
   * (a payment form split over frames has a single field per frame).
   */
  public containsCardForm(): boolean {
    const form = this.getForm();
    return form.numberField !== null || getCardFields(form).some(field => this.hasExplicitAutocomplete(field));
  }

  /**
   * The card fields of the form around the clicked element, or of the whole document without one.
   */
  public getForm(): CardFormFields {
    return this.detectForm();
  }

  /**
   * Whether the clicked element is a card field of a card form: "security code" and "expiry" alone appear on other forms too.
   */
  protected claimsClickedField(): boolean {
    // Quick check on the clicked field alone first: most focused fields are no card field, and the full form scan is far more costly.
    const clickedElements = this.getClickedElements();
    if (!clickedElements.some(element => CARD_FIELD_ENTRIES.some(([entry, types]) => this.matchesEntry(element, entry, types)))) {
      return false;
    }

    const isCardField = getCardFields(this.getForm()).some(field => clickedElements.includes(field)) && this.containsCardForm();
    devLog('[CardFormDetector] getDetectedFieldType:', isCardField ? 'card' : 'null', '-', describeElement(this.clickedElement));
    return isCardField;
  }

  /**
   * Create a form entry. Fields are found most specific first and never reused: an expiry month field also matches the
   * combined expiry patterns.
   */
  protected detectFormFields(wrapper: HTMLElement | null): CardFormFields {
    const claimed: HTMLInputElement[] = [];
    const cvvField = this.claimField(wrapper, CombinedCardFieldPatterns.cvv, [...CARD_INPUT_TYPES, 'password'], claimed);
    const expiryField = this.findExpiryFields(wrapper, claimed);
    const numberField = this.claimField(wrapper, CombinedCardFieldPatterns.number, CARD_INPUT_TYPES, claimed);
    const cardholderField = this.claimField(wrapper, CombinedCardFieldPatterns.cardholder, ['text'], claimed);

    return {
      form: wrapper as HTMLFormElement,
      cardholderField,
      numberField,
      expiryField,
      cvvField,
    };
  }

  /**
   * Find the expiry fields in the form: separate month and year fields, or else a single MM/YY field.
   */
  private findExpiryFields(wrapper: HTMLElement | null, claimed: HTMLInputElement[]): CardFormFields['expiryField'] {
    const month = this.claimField(wrapper, CombinedCardFieldPatterns.expiryMonth, [...CARD_INPUT_TYPES, 'select'], claimed);
    const year = this.claimField(wrapper, CombinedCardFieldPatterns.expiryYear, [...CARD_INPUT_TYPES, 'select'], claimed);
    if (month || year) {
      return { single: null, month, year };
    }

    const single = this.claimField(wrapper, CombinedCardFieldPatterns.expiry, ['text', 'tel'], claimed);
    return { single, month: null, year: null };
  }
}
