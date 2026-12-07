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

    it('should fill the house number as written when the form has no addition field', async () => {
      formFields.houseNumberAdditionField = null;
      mockIdentity.addressLine1 = 'ul. Długa 12/3';

      await fill();

      expect(formFields.addressLine1Field?.value).toBe('ul. Długa');
      expect(formFields.houseNumberField?.value).toBe('12/3');
    });

    it('should keep an email that is already entered', async () => {
      formFields.emailField!.value = 'alias@example.com';

      await fill();

      expect(formFields.emailField?.value).toBe('alias@example.com');
    });
  });

  describe('splitStreetAddress', () => {
    it('should split a street from its house number and addition', () => {
      expect(splitStreetAddress('Kerkstraat 12A')).toEqual({ street: 'Kerkstraat', number: '12', addition: 'A', house: '12A' });
      expect(splitStreetAddress('Hauptstraße 5-7')).toEqual({ street: 'Hauptstraße', number: '5', addition: '7', house: '5-7' });
      expect(splitStreetAddress('Calle Mayor, 5')).toEqual({ street: 'Calle Mayor', number: '5', addition: '', house: '5' });
      expect(splitStreetAddress('Straße des 17. Juni 135')).toEqual({ street: 'Straße des 17. Juni', number: '135', addition: '', house: '135' });
      expect(splitStreetAddress('2e Hugo de Grootstraat 5')).toEqual({ street: '2e Hugo de Grootstraat', number: '5', addition: '', house: '5' });
      expect(splitStreetAddress('12 Main Street')).toEqual({ street: 'Main Street', number: '12', addition: '', house: '12' });
      expect(splitStreetAddress('Main Street')).toBeNull();
    });

    it('should try the house number in front first for a country that writes it there', () => {
      expect(splitStreetAddress('123 Main St Apt 4', 'US')).toEqual({ street: 'Main St Apt 4', number: '123', addition: '', house: '123' });
      expect(splitStreetAddress('Route 66', 'US')).toEqual({ street: 'Route', number: '66', addition: '', house: '66' });
    });

    it('should not hang on long runs of whitespace', () => {
      expect(splitStreetAddress(`a${' '.repeat(5000)}1${'\t'.repeat(5000)}!`)).toBeNull();
      expect(splitStreetAddress(`Kerkstraat ${'1 '.repeat(200)}`)).toBeNull();
    });
  });
});
