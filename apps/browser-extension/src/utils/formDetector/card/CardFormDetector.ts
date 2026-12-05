import { devLog } from '@/utils/devLogger/DevLogger';
import { describeElement, getDescribingHosts, readFieldAttribute } from '@/utils/formDetector/FieldDescription';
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
  protected readonly explicitAutocompleteTokens = CARD_FIELD_ENTRIES.flatMap(([entry]) => entry.autocomplete ?? []);

  protected override readonly exclusionPatterns = [...CombinedFieldExclusionPatterns, ...CombinedCardFieldExclusionPatterns];

  /** Cached result of getForm(). */
  private detectedForm: CardFormFields | null = null;

  /**
   * Whether the form is a payment card form: it has a card number field, or a field named by a card autocomplete token
   * (a payment form split over frames has a single field per frame).
   */
  public containsCardForm(): boolean {
    const form = this.getForm();
    return form.numberField !== null || getCardFields(form).some(field => this.hasCardAutocomplete(field));
  }

  /**
   * The card fields of the form around the clicked element, or of the whole document without one.
   */
  public getForm(): CardFormFields {
    this.detectedForm ??= this.detectFormFields(this.getFormWrapper());
    return this.detectedForm;
  }

  /**
   * {@link DetectedFieldType.Card} when the clicked element is a card field of a card form: "security code" and "expiry" alone
   * appear on other forms too.
   */
  public getDetectedFieldType(): DetectedFieldType | null {
    if (!this.clickedElement) {
      return null;
    }

    const storedFieldType = this.getStoredFieldType();
    if (storedFieldType) {
      return storedFieldType === DetectedFieldType.Card ? DetectedFieldType.Card : null;
    }

    // Quick check on the clicked field alone first: most focused fields are no card field, and the full form scan is far more costly.
    const clickedElements = this.getClickedElements();
    if (!clickedElements.some(element => CARD_FIELD_ENTRIES.some(([entry, types]) => this.matchesEntry(element, entry, types)))) {
      return null;
    }

    const isCardField = getCardFields(this.getForm()).some(field => clickedElements.includes(field)) && this.containsCardForm();
    devLog('[CardFormDetector] getDetectedFieldType:', isCardField ? 'card' : 'null', '—', describeElement(this.clickedElement));
    return isCardField ? DetectedFieldType.Card : null;
  }

  /**
   * Create a form entry. Fields are found most specific first and never reused: an expiry month field also matches the
   * combined expiry patterns.
   */
  protected detectFormFields(wrapper: HTMLElement | null): CardFormFields {
    const detectedFields: HTMLInputElement[] = [];

    /*
     * If the user clicked on a field, skip opacity checks for all fields in the form.
     * This handles forms with transition animations where fields start with opacity:0.
     */
    const checkVisibility = this.clickedElement === null;

    const cvvField = this.findCardField(wrapper, CombinedCardFieldPatterns.cvv, [...CARD_INPUT_TYPES, 'password'], detectedFields, checkVisibility);
    const expiryField = this.findExpiryFields(wrapper, detectedFields, checkVisibility);
    const numberField = this.findCardField(wrapper, CombinedCardFieldPatterns.number, CARD_INPUT_TYPES, detectedFields, checkVisibility);
    const cardholderField = this.findCardField(wrapper, CombinedCardFieldPatterns.cardholder, ['text'], detectedFields, checkVisibility);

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
  private findExpiryFields(wrapper: HTMLElement | null, detectedFields: HTMLInputElement[], checkVisibility: boolean): CardFormFields['expiryField'] {
    const month = this.findCardField(wrapper, CombinedCardFieldPatterns.expiryMonth, [...CARD_INPUT_TYPES, 'select'], detectedFields, checkVisibility);
    const year = this.findCardField(wrapper, CombinedCardFieldPatterns.expiryYear, [...CARD_INPUT_TYPES, 'select'], detectedFields, checkVisibility);
    if (month || year) {
      return { single: null, month, year };
    }

    const single = this.findCardField(wrapper, CombinedCardFieldPatterns.expiry, ['text', 'tel'], detectedFields, checkVisibility);
    return { single, month: null, year: null };
  }

  /**
   * Find one card field that is not one of the fields found before it, and add it to those.
   */
  private findCardField(wrapper: HTMLElement | null, entry: FieldPatternEntry, types: string[], detectedFields: HTMLInputElement[], checkVisibility: boolean): HTMLInputElement | null {
    const field = this.findInputField(wrapper as HTMLFormElement | null, entry, types, detectedFields, checkVisibility);
    if (field) {
      detectedFields.push(field);
    }
    return field;
  }

  /**
   * Whether the field (or the host that describes it) carries a card autocomplete token.
   */
  private hasCardAutocomplete(field: HTMLInputElement): boolean {
    const tokens = readFieldAttribute(field, getDescribingHosts(field), 'data-av-autocomplete', 'autocomplete').split(/\s+/);
    return tokens.some(token => this.explicitAutocompleteTokens.includes(token));
  }
}
