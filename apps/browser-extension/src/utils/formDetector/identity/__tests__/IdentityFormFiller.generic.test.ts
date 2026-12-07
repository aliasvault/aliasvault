import { describe, it, expect, beforeEach, vi } from 'vitest';

import type { IdentityFillData } from '@/utils/types/messaging/IdentityFill';

import { type IdentityFormFields } from '../IdentityFormFields';
import { IdentityFormFiller, splitStreetAddress } from '../IdentityFormFiller';

import { setupTestDOM, createMockFormFields, createMockIdentity, wasTriggerCalledFor } from './TestUtils';

describe('IdentityFormFiller', () => {
  let mockTriggerInputEvents: ReturnType<typeof vi.fn<(element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void>>;
  let formFields: IdentityFormFields;
  let mockIdentity: IdentityFillData;

  beforeEach(() => {
    const { document } = setupTestDOM();
    mockTriggerInputEvents = vi.fn<(element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void>();
    formFields = createMockFormFields(document);
    mockIdentity = createMockIdentity();
  });

  /**
   * Fill the mock form with the mock identity.
   */
  const fill = (): Promise<void> => new IdentityFormFiller(formFields, mockTriggerInputEvents).fillFields(mockIdentity);

  describe('fillFields', () => {
    it('should fill the name and address fields, with the street split over the street and house number fields', async () => {
      await fill();

      expect(formFields.fullNameField?.value).toBe('Jane Doe');
      expect(formFields.firstNameField?.value).toBe('Jane');
      expect(formFields.lastNameField?.value).toBe('Doe');
      expect(formFields.addressLine1Field?.value).toBe('Kerkstraat');
      expect(formFields.houseNumberField?.value).toBe('12');
      expect(formFields.houseNumberAdditionField?.value).toBe('A');
      expect(formFields.postalCodeField?.value).toBe('1234 AB');
      expect(formFields.cityField?.value).toBe('Amsterdam');
      expect(formFields.countryField?.value).toBe('Netherlands');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.cityField)).toBe(true);
    });

    it('should keep an email that is already entered', async () => {
      formFields.emailField!.value = 'alias@example.com';

      await fill();

      expect(formFields.emailField?.value).toBe('alias@example.com');
    });
  });

  describe('splitStreetAddress', () => {
    it('should split a street from its house number and addition', () => {
      expect(splitStreetAddress('Kerkstraat 12A')).toEqual({ street: 'Kerkstraat', number: '12', addition: 'A' });
      expect(splitStreetAddress('12 Main Street')).toEqual({ street: 'Main Street', number: '12', addition: '' });
      expect(splitStreetAddress('Main Street')).toBeNull();
    });
  });
});
