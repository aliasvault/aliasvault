import { describe, expect, it } from 'vitest';

import { DetectedFieldType } from '@/utils/formDetector/FormFields';

import { FormField, setupFormTest, testDetectedFieldType, testField } from './TestUtils';

describe('CardFormDetector English tests', () => {
  describe('English card form 1 detection (autocomplete tokens, single expiry field)', () => {
    const htmlFile = 'en-card-form1.html';

    testField(FormField.Cardholder, 'cc-name', htmlFile);
    testField(FormField.Number, 'cc-number', htmlFile);
    testField(FormField.Expiry, 'cc-exp', htmlFile);
    testField(FormField.Cvv, 'cc-csc', htmlFile);
    testDetectedFieldType('cc-number', htmlFile, DetectedFieldType.Card);

    it('should only detect the fields of the focused field\'s form', () => {
      const { result } = setupFormTest(htmlFile, 'update-cc-number');
      expect(result?.numberField?.id).toBe('update-cc-number');
      expect(result?.cardholderField).toBeNull();
      expect(result?.cvvField).toBeNull();
    });
  });

  describe('English card form 2 detection (names, labels and placeholders, expiry selects)', () => {
    const htmlFile = 'en-card-form2.html';

    testField(FormField.Cardholder, 'holder', htmlFile);
    testField(FormField.Number, 'card-number', htmlFile);
    testField(FormField.ExpiryMonth, 'exp-month', htmlFile);
    testField(FormField.ExpiryYear, 'exp-year', htmlFile);
    testField(FormField.Cvv, 'security', htmlFile);
    testDetectedFieldType('security', htmlFile, DetectedFieldType.Card);
  });

  describe('Payment form split over frames', () => {
    // A frame that only holds the CVC field is still a card form, by its autocomplete token.
    testDetectedFieldType('cvc', 'en-card-frame-cvc.html', DetectedFieldType.Card);
  });

  describe('Forms that are no card form', () => {
    const htmlFile = 'en-not-card-forms.html';

    // "Security code" alone also appears on login forms; without a card number field it is no card form.
    testDetectedFieldType('security-code', htmlFile, null);
    testDetectedFieldType('giftcard-number', htmlFile, null);
    testDetectedFieldType('account-number', htmlFile, null);
  });
});
