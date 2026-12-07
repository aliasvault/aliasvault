import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { detectFieldTypes } from '@/utils/formDetector/FieldTypeDetection';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';

import { createTestDom, FormField, testDetectedFieldType, testField } from './TestUtils';

describe('IdentityFormDetector English tests', () => {
  describe('English identity form 1 detection (ids, names and labels)', () => {
    const htmlFile = 'en-identity-form1.html';

    testField(FormField.Email, 'email', htmlFile);
    testField(FormField.FirstName, 'first-name', htmlFile);
    testField(FormField.LastName, 'last-name', htmlFile);
    testField(FormField.Company, 'company', htmlFile);
    testField(FormField.AddressLine1, 'address1', htmlFile);
    testField(FormField.AddressLine2, 'address2', htmlFile);
    testField(FormField.PostalCode, 'zip', htmlFile);
    testField(FormField.City, 'city', htmlFile);
    testField(FormField.State, 'province', htmlFile);
    testField(FormField.Country, 'country', htmlFile);
    testField(FormField.Phone, 'phone', htmlFile);
    testDetectedFieldType('city', htmlFile, DetectedFieldType.Identity);
    testDetectedFieldType('email', htmlFile, DetectedFieldType.Identity);

    // The card fields are the card detector's.
    testDetectedFieldType('cc-name', htmlFile, null);

    // The email and name fields of an address form are filled by an alias too; the other fields by an identity only.
    it.each([
      ['email', [DetectedFieldType.Identity, DetectedFieldType.Login]],
      ['first-name', [DetectedFieldType.Identity, DetectedFieldType.Login]],
      ['last-name', [DetectedFieldType.Identity, DetectedFieldType.Login]],
      ['address1', [DetectedFieldType.Identity]],
      ['phone', [DetectedFieldType.Identity]],
      ['cc-name', [DetectedFieldType.Card]],
    ])('should detect the field types of #%s', (elementId, expected) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual(expected);
    });

    // Only the fields a user starts an address form with open the popup on focus; the others show just the icon.
    it.each([
      ['email', true],
      ['first-name', true],
      ['last-name', true],
      ['address1', true],
      ['company', false],
      ['address2', false],
      ['zip', false],
      ['city', false],
      ['phone', false],
    ])('should tell whether #%s is a trigger field', (elementId, expected) => {
      const document = createTestDom(htmlFile).window.document;
      expect(new IdentityFormDetector(document, document.getElementById(elementId) as HTMLElement).isTriggerField()).toBe(expected);
    });

    it('should leave the email and name fields to the login detector when identity is skipped', () => {
      const document = createTestDom(htmlFile).window.document;
      for (const elementId of ['email', 'first-name']) {
        expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement, [DetectedFieldType.Identity])).toEqual([DetectedFieldType.Login]);
      }
    });

    it('should use the field types stored on the field by an earlier detection', () => {
      const document = createTestDom(htmlFile).window.document;
      const field = document.getElementById('first-name') as HTMLElement;
      field.setAttribute('data-av-field-type', 'identity login');
      expect(detectFieldTypes(document, field)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });
  });

  describe('A first name field named only by its label', () => {
    // The bare word "name" in another field (here the middle name) must not win the first name over its label ("First name" in Dutch).
    it('should still be a name field an alias fills', () => {
      const { document } = new JSDOM(`<form>
        <label for="f1">Voornaam</label><input id="f1" name="field1" type="text">
        <label for="middle">Tussenvoegsel</label><input id="middle" name="middleName" type="text">
        <label for="zip">Postcode</label><input id="zip" name="zip" type="text">
        <label for="city">Plaats</label><input id="city" name="city" type="text">
        <label for="email">E-mailadres</label><input id="email" name="email" type="email">
      </form>`, { url: 'https://example.com/' }).window;
      expect(detectFieldTypes(document, document.getElementById('f1') as HTMLElement)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });
  });

  describe('Forms that are no identity form', () => {
    // A registration form without an address next to it is filled by an alias.
    testDetectedFieldType('register-name', 'en-identity-form1.html', null);
    testDetectedFieldType('register-email', 'en-identity-form1.html', null);

    it.each(['register-name', 'register-email'])('should leave #%s to the login detector', (elementId) => {
      const document = createTestDom('en-identity-form1.html').window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual([DetectedFieldType.Login]);
    });
  });
});
