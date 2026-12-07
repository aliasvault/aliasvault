import { Gender } from '@aliasvault/models/identity';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { type IdentityFormFields } from '@/utils/formDetector/identity/IdentityFormFields';
import { IdentityFormFiller } from '@/utils/formDetector/identity/IdentityFormFiller';

import { createMockFormFields, createMockIdentity, createTestDom, FormField, testField } from './TestUtils';

describe('IdentityFormDetector Dutch tests', () => {
  describe('Dutch identity form 3 detection (combined house number and addition field)', () => {
    const htmlFile = 'nl-identity-form3.html';

    testField(FormField.Email, 'id-_r_0_', htmlFile);
    testField(FormField.FirstName, 'id-_r_f_', htmlFile);
    testField(FormField.LastName, 'id-_r_i_', htmlFile);
    testField(FormField.Phone, 'id-_r_l_', htmlFile);
    testField(FormField.PostalCode, 'id-_r_1a_', htmlFile);
    testField(FormField.HouseNumber, 'id-_r_1d_', htmlFile);
    testField(FormField.AddressLine1, 'id-_r_1g_', htmlFile);
    testField(FormField.City, 'id-_r_1j_', htmlFile);

    it('should not detect the country search of the hidden country code list', () => {
      const document = createTestDom(htmlFile).window.document;
      expect(new IdentityFormDetector(document, document.getElementById('id-_r_f_') as HTMLElement).getForm().countryField).toBeNull();
    });

    // "Huisnummer en toevoeging" holds the house number with its addition, so it gets "12A" and the street field the street alone.
    it('should fill the house number with its addition and the street without it', async () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('id-_r_f_') as HTMLElement).getForm();
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());

      /**
       * The value of the input with the given id.
       */
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement).value;
      expect(['id-_r_f_', 'id-_r_i_', 'id-_r_1a_', 'id-_r_1d_', 'id-_r_1g_', 'id-_r_1j_'].map(value)).toEqual(['Jane', 'Doe', '1234 AB', '12A', 'Kerkstraat', 'Amsterdam']);
    });

    // The title is a custom dropdown: a button with a listbox of "Dhr.", "Mevr." and "Zeg ik liever niet". The country code dropdown is no title.
    it('should detect the title dropdown with its option for each gender', () => {
      const document = createTestDom(htmlFile).window.document;
      const genderField = new IdentityFormDetector(document, document.getElementById('id-_r_f_') as HTMLElement).getForm().genderField;
      expect(genderField?.kind).toBe('listbox');
      expect(genderField?.control.id).toBe('id-_r_3_');
      expect(genderField?.options[Gender.Male]?.id).toBe('dropdown-item-M');
      expect(genderField?.options[Gender.Female]?.id).toBe('dropdown-item-F');
      expect(genderField?.options[Gender.Other]).toBeUndefined();
    });

    it('should open the title dropdown and click the option of the gender', async () => {
      const document = createTestDom(htmlFile).window.document;
      const clicked: string[] = [];
      document.addEventListener('click', event => clicked.push((event.target as HTMLElement).id));
      const form = new IdentityFormDetector(document, document.getElementById('id-_r_f_') as HTMLElement).getForm();
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());
      expect(clicked).toEqual(['id-_r_3_', 'dropdown-item-F']);
    });
  });

  describe('Gender and title choices', () => {
    /**
     * The gender choice of an address form with the given title control, focused on its first name field.
     */
    const detect = (titleControl: string): { document: Document; genderField: IdentityFormFields['genderField'] } => {
      const { document } = new JSDOM(`<form>${titleControl}
        <label for="first">Voornaam</label><input id="first" type="text">
        <label for="last">Achternaam</label><input id="last" type="text">
        <label for="zip">Postcode</label><input id="zip" type="text">
        <label for="city">Woonplaats</label><input id="city" type="text">
      </form>`, { url: 'https://example.com/' }).window;
      return { document, genderField: new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm().genderField };
    };

    it('should fill a title select', async () => {
      const { document, genderField } = detect('<label for="title">Aanhef</label><select id="title"><option value="">Kies</option><option value="1">Dhr.</option><option value="2">Mevr.</option></select>');
      expect(genderField?.kind).toBe('select');
      await new IdentityFormFiller({ ...createMockFormFields(document), genderField }, vi.fn()).fillFields({ ...createMockIdentity(), gender: Gender.Male });
      expect((document.getElementById('title') as HTMLSelectElement).value).toBe('1');
    });

    it('should fill title radio buttons', async () => {
      const { document, genderField } = detect(['heer', 'mevrouw'].map(value => `<input type="radio" name="salutation" id="${value}" value="${value}"><label for="${value}">${value === 'heer' ? 'De heer' : 'Mevrouw'}</label>`).join(''));
      expect(genderField?.kind).toBe('radio');
      await new IdentityFormFiller({ ...createMockFormFields(document), genderField }, vi.fn()).fillFields(createMockIdentity());
      expect((document.getElementById('mevrouw') as HTMLInputElement).checked).toBe(true);
    });

    it('should not take a select without a male and a female option for a title', () => {
      expect(detect('<label for="size">Maat</label><select id="size"><option>S</option><option>M</option><option>L</option></select>').genderField).toBeNull();
    });
  });
});
