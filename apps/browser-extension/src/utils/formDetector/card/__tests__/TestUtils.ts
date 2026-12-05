import { join } from 'path';

import { createFormTestUtils, setupTestDOM, wasTriggerCalledFor } from '@/utils/formDetector/__tests__/TestUtils';
import { CardFormDetector } from '@/utils/formDetector/card/CardFormDetector';
import { type CardFormFields } from '@/utils/formDetector/card/CardFormFields';
import type { CardFillData } from '@/utils/types/messaging/CardFill';

export enum FormField {
  Cardholder = 'cardholder',
  Number = 'number',
  Expiry = 'expiry',
  ExpiryMonth = 'expiryMonth',
  ExpiryYear = 'expiryYear',
  Cvv = 'cvv'
}

export const { createTestDom, setupFormTest, testField, testDetectedFieldType } = createFormTestUtils<CardFormFields, FormField>({
  testFormsDir: join(__dirname, 'test-forms'),
  /**
   * Create the card form detector for a focused element.
   */
  createDetector: (document, focusedElement) => new CardFormDetector(document, focusedElement),
  nestedFields: {
    [FormField.Expiry]: ['expiryField', 'single'],
    [FormField.ExpiryMonth]: ['expiryField', 'month'],
    [FormField.ExpiryYear]: ['expiryField', 'year'],
  },
});

export { setupTestDOM, wasTriggerCalledFor };

/**
 * Create a mock card form fields object with dummy form element instances and a single expiry field.
 */
export const createMockFormFields = (document: Document): CardFormFields => ({
  form: document.createElement('form'),
  cardholderField: document.createElement('input'),
  numberField: document.createElement('input'),
  expiryField: {
    single: document.createElement('input'),
    month: null,
    year: null
  },
  cvvField: document.createElement('input')
});

/**
 * Create a mock card with dummy values.
 */
export const createMockCard = (): CardFillData => ({
  number: '4111111111111111',
  cardholder: 'Jane Doe',
  expiryMonth: '03',
  expiryYear: '2029',
  cvv: '123'
});

/**
 * Create a select with one option per value/text pair.
 */
export const createSelect = (document: Document, options: [value: string, text: string][]): HTMLSelectElement => {
  const select = document.createElement('select');
  for (const [value, text] of options) {
    const option = document.createElement('option');
    option.value = value;
    option.text = text;
    select.appendChild(option);
  }
  return select;
};
