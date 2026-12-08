import { Gender } from '@aliasvault/models/identity';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { detectFieldTypes } from '@/utils/formDetector/FieldTypeDetection';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { getIdentityFields, IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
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

    // The combined house number and addition field gets "12A", and the street field the street alone.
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

    // The title is a custom dropdown: a button with a listbox of "Mr.", "Mrs." and "Prefer not to say" (in Dutch). The country code list is no title.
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

  describe('Dutch identity form 4 detection (registration with custom radio buttons and a birth date)', () => {
    const htmlFile = 'nl-identity-form4.html';

    testField(FormField.FirstName, 'react-aria-_R_1sel6_', htmlFile);
    testField(FormField.MiddleName, 'react-aria-_R_2sel6_', htmlFile);
    testField(FormField.LastName, 'react-aria-_R_3sel6_', htmlFile);
    testField(FormField.PostalCode, 'react-aria-_R_9cql6_', htmlFile);
    testField(FormField.HouseNumber, 'react-aria-_R_dcql6_', htmlFile);
    testField(FormField.Phone, 'react-aria-_R_4ul6_', htmlFile);
    testField(FormField.Email, 'react-aria-_R_52l6_', htmlFile);

    it('should detect the birth date field with the format of its hint', () => {
      const document = createTestDom(htmlFile).window.document;
      const { birthdateField } = new IdentityFormDetector(document, document.getElementById('react-aria-_R_1sel6_') as HTMLElement).getForm();
      expect(birthdateField.single?.id).toBe('react-aria-_R_6ul6_');
      expect(birthdateField.format).toBe('dd-mm-yyyy');
    });

    // The native radios are hidden copies that only carry the value; the buttons with role="radio" are what the user sees.
    it('should detect the custom radio buttons as the salutation', () => {
      const document = createTestDom(htmlFile).window.document;
      const genderField = new IdentityFormDetector(document, document.getElementById('react-aria-_R_1sel6_') as HTMLElement).getForm().genderField;
      expect(genderField?.kind).toBe('customRadio');
      expect(genderField?.options[Gender.Female]?.id).toBe('FEMALE');
      expect(genderField?.options[Gender.Male]?.id).toBe('MALE');
    });

    it('should fill the form, click the salutation and leave the disabled street and city alone', async () => {
      const document = createTestDom(htmlFile).window.document;
      const clicked: string[] = [];
      document.addEventListener('click', event => clicked.push((event.target as HTMLElement).id));
      const form = new IdentityFormDetector(document, document.getElementById('react-aria-_R_1sel6_') as HTMLElement).getForm();
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());

      /**
       * The value of the input with the given id.
       */
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement).value;
      const ids = ['react-aria-_R_1sel6_', 'react-aria-_R_3sel6_', 'react-aria-_R_9cql6_', 'react-aria-_R_dcql6_', 'react-aria-_R_hcql6_', 'react-aria-_R_lcql6_', 'react-aria-_R_4ul6_', 'react-aria-_R_6ul6_', 'react-aria-_R_52l6_'];
      expect(ids.map(value)).toEqual(['Jane', 'Doe', '1234 AB', '12A', '', '', '+31612345678', '01-02-1990', 'jane@example.com']);
      expect(clicked).toEqual(['FEMALE']);
    });
  });

  describe('Dutch identity form 5 detection (email and address in separate forms)', () => {
    const htmlFile = 'nl-identity-form5.html';

    // Every shipping field has the class "address-attribute"; the autocomplete tokens tell which field each one is.
    it('should detect the email of the form next to the address with the address fields', () => {
      const document = createTestDom(htmlFile).window.document;
      for (const clickedId of ['guest_details-email_address', 'shipping-firstname']) {
        const form = new IdentityFormDetector(document, document.getElementById(clickedId) as HTMLElement).getForm();
        expect(Object.fromEntries(Object.entries(form).filter(([name, field]) => name.endsWith('Field') && field instanceof document.defaultView!.HTMLElement).map(([name, field]) => [name, (field as HTMLElement).id]))).toEqual({
          emailField: 'guest_details-email_address',
          firstNameField: 'shipping-firstname',
          lastNameField: 'shipping-lastname',
          postalCodeField: 'shipping-postcode',
          houseNumberField: 'shipping-street.1',
          countryField: 'shipping-country_id',
          phoneField: 'shipping-telephone',
          companyField: 'shipping-company',
        });
      }
    });

    it.each([['guest_details-email_address'], ['shipping-firstname'], ['shipping-lastname']])('should offer an identity and an alias on #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });
  });

  /**
   * The ids of the input fields of the identity form around the clicked element, by field name.
   */
  const formFieldIds = (document: Document, clickedId: string): Record<string, string> => {
    const form = new IdentityFormDetector(document, document.getElementById(clickedId) as HTMLElement).getForm();
    return Object.fromEntries(Object.entries(form).filter(([name, field]) => name.endsWith('Field') && field instanceof document.defaultView!.HTMLElement).map(([name, field]) => [name, (field as HTMLElement).id]));
  };

  describe('Dutch identity form 6 detection (shipping autocomplete tokens, address behind a postal code lookup)', () => {
    const htmlFile = 'nl-identity-form6.html';

    // The street, postal code and city fields only show after the "Enter an address manually" button (in Dutch); the "shipping" tokens mark the form.
    it.each([['shipping_firstname'], ['shipping_lastname'], ['customer_email']])('should offer an identity and an alias on #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });

    it('should detect the birth date by its autocomplete token, not as the city its label ("Birth date" in Dutch) holds', () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('shipping_firstname') as HTMLElement).getForm();
      expect(form.birthdateField.single?.id).toBe(':rf:');
      expect(formFieldIds(document, 'shipping_firstname')).toEqual({
        emailField: 'customer_email',
        firstNameField: 'shipping_firstname',
        lastNameField: 'shipping_lastname',
        phoneField: ':rb:',
      });
    });
  });

  describe('Dutch identity form 7 detection (postal code with "address" in its class)', () => {
    const htmlFile = 'nl-identity-form7.html';

    testField(FormField.PostalCode, 'dwfrm_orderaddressfull_addressFields_postal_NL', htmlFile);
    testField(FormField.HouseNumber, 'dwfrm_orderaddressfull_addressFields_houseNumber_NL', htmlFile);
    testField(FormField.AddressLine1, 'dwfrm_orderaddressfull_addressFields_streetName_NL', htmlFile);
    testField(FormField.City, 'dwfrm_orderaddressfull_addressFields_city_NL', htmlFile);

    it('should keep the postal code when the street and city wait hidden for the postal code lookup', () => {
      const document = createTestDom(htmlFile).window.document;
      (document.querySelector('.js-form-row-street-city') as HTMLElement).style.display = 'none';
      const fields = formFieldIds(document, 'dwfrm_orderaddressfull_addressFields_name_firstname_NL');
      expect(fields.postalCodeField).toBe('dwfrm_orderaddressfull_addressFields_postal_NL');
      expect(fields.addressLine1Field).toBeUndefined();
    });
  });

  describe('Dutch identity form 8 detection (Magento guest email named "username" next to the billing address form)', () => {
    const htmlFile = 'nl-identity-form8.html';

    it.each([['customer-email'], ['VY0XMES']])('should offer an identity and an alias on #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });

    it('should fill the email field with the billing address, and skip the hidden shipping address', () => {
      const document = createTestDom(htmlFile).window.document;
      expect(formFieldIds(document, 'customer-email')).toEqual({
        emailField: 'customer-email',
        firstNameField: 'VY0XMES',
        lastNameField: 'QDUJ3MT',
        countryField: 'F88B62C',
        postalCodeField: 'IMEKJYY',
        houseNumberField: 'L1XXIK3',
        addressLine1Field: 'MA5TA1S',
        cityField: 'DRR00L2',
        phoneField: 'EL5STFB',
      });
    });
  });

  describe('Dutch identity form 9 detection (checkout step with a name and email before the address, no <form>)', () => {
    const htmlFile = 'nl-identity-form9.html';

    // The "Continue to shipping" button (in Dutch) makes it a checkout step, which only the identity fills.
    it.each([['first_name_1f0c2a'], ['last_name_8d41b7'], ['email_3e9a55']])('should offer only the identity on #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual([DetectedFieldType.Identity]);
    });

    it('should detect the title radio buttons by their aria-label', () => {
      const document = createTestDom(htmlFile).window.document;
      const { genderField } = new IdentityFormDetector(document, document.getElementById('first_name_1f0c2a') as HTMLElement).getForm();
      expect(genderField?.kind).toBe('radio');
      expect(genderField?.options[Gender.Female]?.id).toBe('gender_f');
      expect(genderField?.options[Gender.Male]?.id).toBe('gender_m');
    });

    it('should leave the form to the alias without a checkout word', () => {
      const document = createTestDom(htmlFile).window.document;
      (document.querySelector('shop-button button') as HTMLElement).textContent = 'Inschrijven';
      expect(detectFieldTypes(document, document.getElementById('first_name_1f0c2a') as HTMLElement)).toEqual([DetectedFieldType.Login]);
    });

    it('should take a checkout word in the page path', () => {
      const { document } = new JSDOM(createTestDom(htmlFile).serialize(), { url: 'https://shop.example/nl/checkout/gegevens' }).window;
      (document.querySelector('shop-button button') as HTMLElement).textContent = 'Volgende';
      expect(detectFieldTypes(document, document.getElementById('first_name_1f0c2a') as HTMLElement)).toEqual([DetectedFieldType.Identity]);
    });
  });

  describe('Dutch identity form 10 detection (checkout with an address search box instead of address fields)', () => {
    const htmlFile = 'nl-identity-form10.html';

    // The "Continue to payment" button (in Dutch) makes it a checkout step.
    it.each([['shippingDetails.email'], ['shippingDetails.firstName'], ['shippingDetails.lastName']])('should offer only the identity on #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual([DetectedFieldType.Identity]);
    });

    it('should fill the name, email and phone, and leave the address search box to the user', () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('shippingDetails.firstName') as HTMLElement).getForm();
      const names = getIdentityFields(form).map(field => field.getAttribute('name')).sort();
      expect(names).toEqual(['shippingDetails.email', 'shippingDetails.firstName', 'shippingDetails.lastName', 'shippingDetails.telephone']);
      expect(detectFieldTypes(document, document.getElementById('street-address') as HTMLElement)).toEqual([]);
    });

    it('should leave a form with a visible password field to the alias', () => {
      const document = createTestDom(htmlFile).window.document;
      document.querySelector('form')?.insertAdjacentHTML('beforeend', '<label for="password">Wachtwoord</label><input id="password" type="password">');
      expect(detectFieldTypes(document, document.getElementById('shippingDetails.firstName') as HTMLElement)).toEqual([DetectedFieldType.Login]);
    });
  });

  describe('Dutch identity form 11 detection (email in a login form next to address fields outside every form)', () => {
    const htmlFile = 'nl-identity-form11.html';

    // The password of the login form stays hidden until the shop knows the email, so the email belongs to the address.
    it.each([['checkout-login-email'], ['shipping-address-firstname'], ['shipping-address-lastname']])('should offer an identity and an alias on #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById(elementId) as HTMLElement)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });

    // "autocomplete-postcode" holds the Swedish word for email, and every name holds "shipping-address".
    it('should detect the postal code and the name fields, not a second email and a street', () => {
      const document = createTestDom(htmlFile).window.document;
      expect(detectFieldTypes(document, document.getElementById('shipping-autocomplete-postcode') as HTMLElement)).toEqual([DetectedFieldType.Identity]);
      expect(formFieldIds(document, 'checkout-login-email')).toEqual({
        emailField: 'checkout-login-email',
        companyField: 'shipping-address-company',
        firstNameField: 'shipping-address-firstname',
        lastNameField: 'shipping-address-lastname',
        postalCodeField: 'shipping-autocomplete-postcode',
        houseNumberField: 'shipping-autocomplete-house-number',
        houseNumberAdditionField: 'shipping-autocomplete-addition',
        phoneField: 'shipping-address-telephone',
      });
    });

    it('should fill the postal code without its space when the field is too short for it', async () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('checkout-login-email') as HTMLElement).getForm();
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());
      expect((document.getElementById('shipping-autocomplete-postcode') as HTMLInputElement).value).toBe('1234AB');
      expect((document.getElementById('checkout-login-email') as HTMLInputElement).value).toBe('jane@example.com');
    });

    it('should offer only the identity on a checkout page', () => {
      const { document } = new JSDOM(createTestDom(htmlFile).serialize(), { url: 'https://shop.example/checkout' }).window;
      expect(detectFieldTypes(document, document.getElementById('checkout-login-email') as HTMLElement)).toEqual([DetectedFieldType.Identity]);
    });
  });

  describe('Dutch identity form 12 detection (birth date in a tel input with a "DD.MM.YYYY" hint in Dutch)', () => {
    const htmlFile = 'nl-identity-form12.html';

    it('should fill the birth date in the format of its hint, and the gender', async () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('_r_26_') as HTMLElement).getForm();
      expect(form.birthdateField.single?.id).toBe('_r_2d_');
      expect(form.birthdateField.format).toBe('dd.mm.yyyy');
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());
      expect((document.getElementById('_r_2d_') as HTMLInputElement).value).toBe('01.02.1990');
      expect((document.querySelector('input[name="gender"][value="f"]') as HTMLInputElement).checked).toBe(true);
    });

    // The street and city come from a lookup that starts on the user's typing in the postcode and house number fields.
    it('should focus, type and leave each field like a user, and give the focus back', async () => {
      const document = createTestDom(htmlFile).window.document;

      /**
       * The page has the focus, as after a pick in the popup.
       */
      document.hasFocus = (): boolean => true;
      const firstName = document.getElementById('_r_26_') as HTMLInputElement;
      const postcode = document.getElementById('_r_28_') as HTMLInputElement;
      const events: string[] = [];
      for (const type of ['focus', 'keydown', 'keypress', 'keyup', 'blur']) {
        postcode.addEventListener(type, () => events.push(type));
      }

      /**
       * Note the input events of the postcode field.
       */
      const triggerInputEvents = vi.fn((element: HTMLElement) => element === postcode && events.push('input'));
      firstName.focus();
      await new IdentityFormFiller(new IdentityFormDetector(document, firstName).getForm(), triggerInputEvents).fillFields(createMockIdentity());
      expect(events).toEqual(['focus', 'keydown', 'keypress', 'input', 'keyup', 'blur']);
      expect(document.activeElement).toBe(firstName);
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

    it('should leave a title select or radio button that already shows the gender alone', async () => {
      const titleSelect = '<label for="title">Aanhef</label><select id="title"><option value="">Kies</option><option value="1">Dhr.</option><option value="2" selected>Mevr.</option></select>';
      const titleRadios = ['heer', 'mevrouw'].map(value => `<input type="radio" name="salutation" id="${value}" value="${value}"${value === 'mevrouw' ? ' checked' : ''}>`
        + `<label for="${value}">${value === 'heer' ? 'De heer' : 'Mevrouw'}</label>`).join('');
      for (const [control, chosenId] of [[titleSelect, 'title'], [titleRadios, 'mevrouw']]) {
        const { document, genderField } = detect(control);
        const triggerInputEvents = vi.fn();
        await new IdentityFormFiller({ ...createMockFormFields(document), genderField }, triggerInputEvents).fillFields(createMockIdentity());
        expect(triggerInputEvents.mock.calls.filter(([element]) => element === document.getElementById(chosenId))).toHaveLength(0);
      }
    });

    it('should not take a select without a male and a female option for a title', () => {
      expect(detect('<label for="size">Maat</label><select id="size"><option>S</option><option>M</option><option>L</option></select>').genderField).toBeNull();
    });
  });
});
