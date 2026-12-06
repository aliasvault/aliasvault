import { describe, it, expect, beforeEach, vi } from 'vitest';

import type { CardFillData } from '@/utils/types/messaging/CardFill';

import { type CardFormFields } from '../CardFormFields';
import { CardFormFiller, formatExpiry } from '../CardFormFiller';

import { setupTestDOM, createMockFormFields, createMockCard, createSelect, wasTriggerCalledFor } from './TestUtils';

describe('CardFormFiller', () => {
  let mockTriggerInputEvents: ReturnType<typeof vi.fn<(element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void>>;
  let formFields: CardFormFields;
  let mockCard: CardFillData;
  let document: Document;

  beforeEach(() => {
    const { document: doc } = setupTestDOM();
    document = doc;
    mockTriggerInputEvents = vi.fn<(element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void>();
    formFields = createMockFormFields(document);
    mockCard = createMockCard();
  });

  /**
   * Fill the mock form with the given card.
   */
  const fill = (card: CardFillData = mockCard): Promise<void> => new CardFormFiller(formFields, mockTriggerInputEvents).fillFields(card);

  describe('fillFields', () => {
    it('should fill every card field', async () => {
      await fill();

      expect(formFields.cardholderField?.value).toBe('Jane Doe');
      expect(formFields.numberField?.value).toBe('4111111111111111');
      expect(formFields.expiryField.single?.value).toBe('03/29');
      expect(formFields.cvvField?.value).toBe('123');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.numberField)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.cvvField)).toBe(true);
    });

    it('should leave a field without a value in the card alone', async () => {
      formFields.cvvField!.value = 'keep';

      await fill({ ...mockCard, cvv: undefined });

      expect(formFields.cvvField?.value).toBe('keep');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.cvvField)).toBe(false);
    });

    it('should fill separate month and year inputs, with a two digit year when the field only has room for two', async () => {
      const year = document.createElement('input');
      year.maxLength = 2;
      formFields.expiryField = { single: null, month: document.createElement('input'), year };

      await fill();

      expect(formFields.expiryField.month?.value).toBe('03');
      expect(formFields.expiryField.year?.value).toBe('29');
    });

    it('should pick the month and year options by their text when the values differ', async () => {
      const month = createSelect(document, [['', 'MM'], ['0', '01'], ['1', '02'], ['2', '03'], ['3', '04']]);
      const year = createSelect(document, [['', 'YY'], ['28', '2028'], ['29', '2029']]);
      formFields.expiryField = { single: null, month: month as unknown as HTMLInputElement, year: year as unknown as HTMLInputElement };

      await fill();

      expect(month.value).toBe('2');
      expect(year.value).toBe('29');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, month)).toBe(true);
    });
  });

  describe('formatExpiry', () => {
    it('should format a combined expiry field after its placeholder or length', () => {
      /**
       * The expiry text for an input with the given attributes.
       */
      const format = (attributes: Record<string, string>): string => {
        const input = document.createElement('input');
        Object.entries(attributes).forEach(([name, value]) => input.setAttribute(name, value));
        return formatExpiry(input, '03', '2029');
      };

      expect(format({})).toBe('03/29');
      expect(format({ placeholder: 'MM / YY' })).toBe('03 / 29');
      expect(format({ placeholder: 'MM/YYYY' })).toBe('03/2029');
      expect(format({ placeholder: 'MM-JJ' })).toBe('03-29');
      expect(format({ placeholder: 'MM/JJJJ' })).toBe('03/2029');
      expect(format({ maxlength: '4' })).toBe('0329');
      expect(format({ maxlength: '7' })).toBe('03/2029');
    });
  });
});
