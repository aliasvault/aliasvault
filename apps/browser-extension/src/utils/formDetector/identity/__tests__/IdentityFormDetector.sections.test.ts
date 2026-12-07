import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { detectFieldTypes } from '@/utils/formDetector/FieldTypeDetection';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { IdentityFormFiller } from '@/utils/formDetector/identity/IdentityFormFiller';

import { createMockIdentity, createTestDom } from './TestUtils';

/** The delivery block of nl-identity-form1.html with the contact fields above it. */
const DELIVERY_FIELDS = {
  emailField: 'email',
  phoneField: 'phone',
  firstNameField: 'd-first',
  lastNameField: 'd-last',
  postalCodeField: 'd-zip',
  houseNumberField: 'd-nr',
  houseNumberAdditionField: 'd-add',
  addressLine1Field: 'd-street',
  cityField: 'd-city',
};

/** The invoice block of nl-identity-form1.html. */
const INVOICE_FIELDS = {
  firstNameField: 'i-first',
  lastNameField: 'i-last',
  companyField: 'i-company',
  postalCodeField: 'i-zip',
  houseNumberField: 'i-nr',
  houseNumberAdditionField: 'i-add',
  addressLine1Field: 'i-street',
  cityField: 'i-city',
};

/**
 * The ids of the identity fields detected for the clicked element, by field name.
 */
function detectedIds(document: Document, clickedId: string): Record<string, string> {
  const form = new IdentityFormDetector(document, document.getElementById(clickedId) as HTMLElement).getForm();
  return Object.fromEntries(Object.entries(form).filter(([name, field]) => name !== 'form' && field !== null).map(([name, field]) => [name, (field as HTMLElement).id]));
}

/**
 * The field types of the element with the given id.
 */
function fieldTypes(document: Document, elementId: string): DetectedFieldType[] {
  return detectFieldTypes(document, document.getElementById(elementId) as HTMLElement);
}

/**
 * A document with the given body.
 */
function createDom(body: string): Document {
  return new JSDOM(`<!DOCTYPE html><html><body>${body}</body></html>`, { url: 'https://example.com/' }).window.document;
}

/**
 * An address block with ids that start with `prefix`.
 */
function addressBlock(prefix: string, attributes: Record<string, string> = {}): string {
  /**
   * One labeled input.
   */
  const input = (id: string, name: string, label: string): string => `<label for="${prefix}-${id}">${label}</label><input id="${prefix}-${id}" name="${prefix}[${name}]" type="text"${attributes[id] ? ` ${attributes[id]}` : ''}>`;
  return input('first', 'first_name', 'First name') + input('last', 'last_name', 'Last name') + input('street', 'address1', 'Street address') + input('zip', 'zip', 'Postal code') + input('city', 'city', 'City');
}

describe('IdentityFormDetector with several address sections', () => {
  describe('A delivery and an invoice address in one form (nl-identity-form1.html)', () => {
    const htmlFile = 'nl-identity-form1.html';

    it('should detect the delivery block with the contact fields above it', () => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectedIds(document, 'd-first')).toEqual(DELIVERY_FIELDS);
      expect(detectedIds(document, 'd-city')).toEqual(DELIVERY_FIELDS);
    });

    it('should give the contact fields outside every block to the first block', () => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectedIds(document, 'email')).toEqual(DELIVERY_FIELDS);
    });

    it('should give the contact fields to the first block when both blocks share a wrapper', () => {
      const document = createTestDom(htmlFile).window.document;
      const wrapper = document.createElement('div');
      wrapper.append(...['delivery', 'same-address', 'invoice'].map(id => (document.getElementById(id) as HTMLElement).closest('fieldset, label') as HTMLElement));
      (document.getElementById('contact') as HTMLElement).after(wrapper);
      expect(detectedIds(document, 'email')).toEqual(DELIVERY_FIELDS);
      expect(detectedIds(document, 'i-first')).toEqual(INVOICE_FIELDS);
    });

    it('should detect the invoice block on its own', () => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectedIds(document, 'i-first')).toEqual(INVOICE_FIELDS);
      expect(detectedIds(document, 'i-zip')).toEqual(INVOICE_FIELDS);
    });

    it('should open the identity popup on the fields of the invoice block', () => {
      const document = createTestDom(htmlFile).window.document;
      expect(fieldTypes(document, 'i-first')).toEqual([DetectedFieldType.Identity]);
      expect(fieldTypes(document, 'i-city')).toEqual([DetectedFieldType.Identity]);
      expect(new IdentityFormDetector(document, document.getElementById('i-first') as HTMLElement).isTriggerField()).toBe(true);
      expect(new IdentityFormDetector(document, document.getElementById('i-zip') as HTMLElement).isTriggerField()).toBe(false);
    });

    it('should fill the clicked block only, and keep the email of the delivery block', async () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('i-first') as HTMLElement).getForm();
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());

      /**
       * The value of the input with the given id.
       */
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement).value;
      expect([value('i-first'), value('i-last'), value('i-company'), value('i-zip'), value('i-nr'), value('i-add'), value('i-street'), value('i-city')])
        .toEqual(['Jane', 'Doe', 'Example Inc.', '1234 AB', '12', 'A', 'Kerkstraat', 'Amsterdam']);
      expect(['email', 'phone', 'd-first', 'd-last', 'd-zip', 'd-nr', 'd-add', 'd-street', 'd-city'].map(value)).toEqual(Array(9).fill(''));
    });

    it('should only detect the delivery block while the invoice block is hidden', () => {
      const document = createTestDom(htmlFile).window.document;
      (document.getElementById('invoice') as HTMLElement).style.display = 'none';
      expect(detectedIds(document, 'd-first')).toEqual(DELIVERY_FIELDS);
      expect(fieldTypes(document, 'i-first')).toEqual([]);
    });
  });

  describe('Address blocks in separate forms', () => {
    it('should detect each form on its own', () => {
      const document = createDom(`<form id="shipping">${addressBlock('s')}</form><form id="billing">${addressBlock('b')}</form>`);
      expect(detectedIds(document, 's-first')).toEqual({ firstNameField: 's-first', lastNameField: 's-last', addressLine1Field: 's-street', postalCodeField: 's-zip', cityField: 's-city' });
      expect(detectedIds(document, 'b-city')).toEqual({ firstNameField: 'b-first', lastNameField: 'b-last', addressLine1Field: 'b-street', postalCodeField: 'b-zip', cityField: 'b-city' });
    });
  });

  describe('Address blocks without a form element', () => {
    it('should detect each block on its own', () => {
      const document = createDom(`<div id="shipping">${addressBlock('s')}</div><div id="billing">${addressBlock('b')}</div>`);
      expect(detectedIds(document, 's-zip')).toEqual({ firstNameField: 's-first', lastNameField: 's-last', addressLine1Field: 's-street', postalCodeField: 's-zip', cityField: 's-city' });
      expect(detectedIds(document, 'b-first')).toEqual({ firstNameField: 'b-first', lastNameField: 'b-last', addressLine1Field: 'b-street', postalCodeField: 'b-zip', cityField: 'b-city' });
    });
  });

  describe('Address blocks with different markup', () => {
    // The autocomplete tokens of the billing block match better, but must not pull its fields into the shipping block.
    it('should keep the fields of each block together', () => {
      const billing = addressBlock('b', {
        first: 'autocomplete="billing given-name"',
        last: 'autocomplete="billing family-name"',
        street: 'autocomplete="billing address-line1"',
        zip: 'autocomplete="billing postal-code"',
        city: 'autocomplete="billing address-level2"',
      });
      const document = createDom(`<form><div>${addressBlock('s')}</div><div>${billing}</div></form>`);
      expect(detectedIds(document, 's-first')).toEqual({ firstNameField: 's-first', lastNameField: 's-last', addressLine1Field: 's-street', postalCodeField: 's-zip', cityField: 's-city' });
      expect(detectedIds(document, 'b-first')).toEqual({ firstNameField: 'b-first', lastNameField: 'b-last', addressLine1Field: 'b-street', postalCodeField: 'b-zip', cityField: 'b-city' });
    });
  });

  describe('A delivery address without an element of its own (nl-identity-form2.html)', () => {
    const htmlFile = 'nl-identity-form2.html';

    // The name row and the postcode lookup of the delivery address are siblings of the invoice container, phone and email.
    const delivery = {
      firstNameField: 'shipment_address_first_name',
      lastNameField: 'shipment_address_last_name',
      postalCodeField: 'shipment_address_post_code',
      houseNumberField: 'shipment_address_house_number',
      houseNumberAdditionField: 'shipment_address_house_number_addition',
      addressLine1Field: 'shipment_address_street',
      cityField: 'shipment_address_city',
      phoneField: 'phone_number',
      emailField: 'email_address',
    };
    const invoice = {
      firstNameField: 'first_name',
      lastNameField: 'last_name',
      postalCodeField: 'post_code',
      houseNumberField: 'house_number',
      houseNumberAdditionField: 'house_number_addition',
      addressLine1Field: 'street',
      cityField: 'city',
    };

    it.each(['shipment_address_first_name', 'shipment_address_last_name', 'shipment_address_post_code', 'shipment_address_street', 'email_address'])('should detect the delivery address from #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectedIds(document, elementId)).toEqual(delivery);
    });

    it.each(['first_name', 'post_code', 'city'])('should detect the invoice address from #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectedIds(document, elementId)).toEqual(invoice);
    });

    it.each(['shipment_address_first_name', 'shipment_address_last_name', 'first_name', 'last_name'])('should open the identity popup on #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(fieldTypes(document, elementId)[0]).toBe(DetectedFieldType.Identity);
      expect(new IdentityFormDetector(document, document.getElementById(elementId) as HTMLElement).isTriggerField()).toBe(true);
    });

    it('should fill the delivery address with the phone and email, and leave the invoice address empty', async () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('shipment_address_first_name') as HTMLElement).getForm();
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());

      /**
       * The value of the input with the given id.
       */
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement).value;
      expect(Object.values(delivery).map(value)).toEqual(['Jane', 'Doe', '1234 AB', '12', 'A', 'Kerkstraat', 'Amsterdam', '+31612345678', 'jane@example.com']);
      expect(Object.values(invoice).map(value)).toEqual(Array(7).fill(''));
    });

    it('should detect only the delivery address while the invoice address is hidden', () => {
      const document = createTestDom(htmlFile).window.document;
      (document.getElementById('invoice-address') as HTMLElement).style.display = 'none';
      expect(detectedIds(document, 'shipment_address_first_name')).toEqual(delivery);
    });
  });

  describe('A field of the delivery section that is not recognized', () => {
    // The first name of the invoice section must not stand in for the delivery first name.
    it('should leave it out instead of taking the field of the other section', () => {
      const document = createTestDom('nl-identity-form1.html').window.document;
      const deliveryFirstName = document.getElementById('d-first') as HTMLInputElement;
      document.querySelector('label[for="d-first"]')?.remove();
      deliveryFirstName.id = 'unknown';
      deliveryFirstName.name = 'field1';

      const { firstNameField: _, ...deliveryWithoutFirstName } = DELIVERY_FIELDS;
      expect(detectedIds(document, 'd-last')).toEqual(deliveryWithoutFirstName);
      expect(detectedIds(document, 'i-first')).toEqual(INVOICE_FIELDS);
    });
  });

  describe('Sections with a postcode lookup and the fields in rows', () => {
    /**
     * A section without street and city fields (the shop looks them up from postcode and house number), names and address in rows.
     */
    const section = (prefix: string): string => `<div id="${prefix}">
      <div class="row">${['Voornaam', 'Tussenvoegsel', 'Achternaam'].map((label, i) => `<label for="${prefix}-n${i}">${label}</label><input id="${prefix}-n${i}" type="text">`).join('')}</div>
      <div class="row">${['Postcode', 'Huisnummer', 'Toevoeging'].map((label, i) => `<label for="${prefix}-a${i}">${label}</label><input id="${prefix}-a${i}" type="text">`).join('')}</div>
    </div>`;

    it('should detect the names and the address of the clicked section together', () => {
      const document = createDom(`<form>${section('d')}${section('i')}</form>`);
      /**
       * The ids of the fields of a section, by field name.
       */
      const fields = (prefix: string): Record<string, string> => ({
        firstNameField: `${prefix}-n0`, middleNameField: `${prefix}-n1`, lastNameField: `${prefix}-n2`,
        postalCodeField: `${prefix}-a0`, houseNumberField: `${prefix}-a1`, houseNumberAdditionField: `${prefix}-a2`,
      });
      expect(detectedIds(document, 'd-n0')).toEqual(fields('d'));
      expect(detectedIds(document, 'i-a0')).toEqual(fields('i'));
      expect(fieldTypes(document, 'i-n0')).toEqual([DetectedFieldType.Identity]);
    });
  });

  describe('Address blocks without an element of their own', () => {
    // All fields are siblings: the second block starts at the first field that repeats one of the first block.
    it('should detect each block on its own', () => {
      const document = createDom(`<form>${addressBlock('s')}${addressBlock('b')}</form>`);
      expect(detectedIds(document, 's-first')).toEqual({ firstNameField: 's-first', lastNameField: 's-last', addressLine1Field: 's-street', postalCodeField: 's-zip', cityField: 's-city' });
      expect(detectedIds(document, 'b-city')).toEqual({ firstNameField: 'b-first', lastNameField: 'b-last', addressLine1Field: 'b-street', postalCodeField: 'b-zip', cityField: 'b-city' });
    });
  });
});
