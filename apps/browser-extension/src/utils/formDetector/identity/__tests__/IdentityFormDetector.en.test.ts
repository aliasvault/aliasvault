import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { detectFieldTypes } from '@/utils/formDetector/FieldTypeDetection';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { IdentityFormFiller } from '@/utils/formDetector/identity/IdentityFormFiller';

import { createMockIdentity, createTestDom, FormField, testDetectedFieldType, testField } from './TestUtils';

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

  describe('English identity form 2 detection (billing address with a card, without a form element)', () => {
    const htmlFile = 'en-identity-form2.html';

    testField(FormField.FirstName, 'new_firstName', htmlFile);
    testField(FormField.LastName, 'new_lastNameOrSurname', htmlFile);
    testField(FormField.AddressLine1, 'c45d53b3-0187-4edc-ad47-7f1f1688a224', htmlFile);
    testField(FormField.AddressLine2, 'new_address2', htmlFile);
    testField(FormField.City, 'new_cityOrTown', htmlFile);
    testField(FormField.State, 'new_stateOrProvince', htmlFile);
    testField(FormField.PostalCode, 'new_postalOrZipCode', htmlFile);
    testField(FormField.Phone, 'new_phoneNumbers', htmlFile);
    testDetectedFieldType('new_phoneNumbers', htmlFile, DetectedFieldType.Identity);

    // The card fields are the card detector's.
    testDetectedFieldType('cc-number', htmlFile, null);

    // Without a form element the whole page is searched, where a phone field outside the address would win the phone.
    it.each([['new_phoneNumbers'], ['new_firstName']])('should take the phone field of the address over one elsewhere on the page, from #%s', (elementId) => {
      const document = createTestDom(htmlFile).window.document;
      document.body.insertAdjacentHTML('afterbegin', '<div><label for="account-phone">Phone</label><input id="account-phone" name="phone" type="tel"></div>');
      expect(new IdentityFormDetector(document, document.getElementById(elementId) as HTMLElement).getForm().phoneField?.id).toBe('new_phoneNumbers');
      expect(detectFieldTypes(document, document.getElementById('new_phoneNumbers') as HTMLElement)).toEqual([DetectedFieldType.Identity]);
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

  describe('An email field without a password field', () => {
    const emailField = '<label for="email">Email address</label><input id="email" name="email" type="email">';

    /**
     * The field types of the email field of the form, on a page at the given path.
     */
    const emailFieldTypes = (formHtml: string, path: string = '/'): DetectedFieldType[] => {
      const { document } = new JSDOM(`<form>${formHtml}</form>`, { url: `https://shop.example${path}` }).window;
      return detectFieldTypes(document, document.getElementById('email') as HTMLElement);
    };

    // The email step of a checkout, or a newsletter: the user's own email is as likely as a login or an alias.
    it('should offer an identity next to the logins', () => {
      expect(emailFieldTypes(`${emailField}<button type="submit">Continue</button>`)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });

    // "Enter your email so we can check for an account" doubles as the shop's login, so the logins stay.
    it('should keep the logins on the email step of a checkout', () => {
      expect(emailFieldTypes(`${emailField}<button type="submit">Continue to checkout</button>`, '/checkout')).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });

    it('should leave a sign-in form with a visible password field to the logins', () => {
      expect(emailFieldTypes(`${emailField}<label for="password">Password</label><input id="password" type="password">`)).toEqual([DetectedFieldType.Login]);
    });
  });

  describe('An email confirmation field', () => {
    /**
     * An address form with the given email fields, and the value of one of its inputs.
     */
    const createForm = (emailFields: string): { document: Document; value: (id: string) => string } => {
      const { document } = new JSDOM(`<form>${emailFields}
        <label for="first">First name</label><input id="first" type="text">
        <label for="zip">Postcode</label><input id="zip" type="text">
        <label for="city">City</label><input id="city" type="text">
      </form>`, { url: 'https://shop.example/' }).window;

      /**
       * The value of the input with the given id.
       */
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement).value;
      return { document, value };
    };
    const emailAndConfirm = '<label for="email">Email</label><input id="email" type="email"><label for="email2">Confirm email</label><input id="email2" type="email">';

    it('should fill the email and its confirmation', async () => {
      const { document, value } = createForm(emailAndConfirm);
      const form = new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm();
      expect(form.emailConfirmField?.id).toBe('email2');
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());
      expect([value('email'), value('email2')]).toEqual(['jane@example.com', 'jane@example.com']);
    });

    it('should repeat an email the user already entered', async () => {
      const { document, value } = createForm(emailAndConfirm);
      (document.getElementById('email') as HTMLInputElement).value = 'shop@alias.example';
      await new IdentityFormFiller(new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm(), vi.fn()).fillFields(createMockIdentity());
      expect(value('email2')).toBe('shop@alias.example');
    });

    it('should offer the identity and the logins on the confirmation field', () => {
      const { document } = createForm(emailAndConfirm);
      expect(detectFieldTypes(document, document.getElementById('email2') as HTMLElement)).toEqual([DetectedFieldType.Identity, DetectedFieldType.Login]);
    });

    // "Verification" is a confirmation word, but a code field is no email field.
    it('should not take a verification code field for the confirmation', () => {
      const { document } = createForm('<label for="email">Email</label><input id="email" type="email"><label for="code">Verification code</label><input id="code" type="text">');
      expect(new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm().emailConfirmField).toBeNull();
    });
  });

  describe('Fields that already hold the value', () => {
    /**
     * Fill an address form with the given extra control (id "control") with the mock identity (NL, Noord-Holland), counting the
     * control's input events.
     */
    const fillWithControl = async (control: string): Promise<{ value: string; events: number }> => {
      const { document } = new JSDOM(`<form>
        <label for="first">First name</label><input id="first" type="text">
        <label for="zip">Postcode</label><input id="zip" type="text">
        <label for="city">City</label><input id="city" type="text">
        ${control}
      </form>`, { url: 'https://shop.example/' }).window;
      const element = document.getElementById('control') as HTMLInputElement;
      const triggerInputEvents = vi.fn();
      await new IdentityFormFiller(new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm(), triggerInputEvents).fillFields(createMockIdentity());
      return { value: element.value, events: triggerInputEvents.mock.calls.filter(([target]) => target === element).length };
    };

    /**
     * A select with the given label and options (value, text), with the given value selected.
     */
    const select = (label: string, options: string[][], selected: string): string => `<label for="control">${label}</label><select id="control">${options
      .map(([value, text]) => `<option value="${value}"${value === selected ? ' selected' : ''}>${text}</option>`).join('')}</select>`;
    const countries = [['BE', 'Belgium'], ['NL', 'Netherlands']];

    // Some checkouts reset the address, or fail, when a select gets a change event for the value it already has.
    it('should leave a country select that already holds the country alone', async () => {
      expect(await fillWithControl(select('Country', countries, 'NL'))).toEqual({ value: 'NL', events: 0 });
    });

    it('should set a country select that holds another country', async () => {
      expect(await fillWithControl(select('Country', countries, 'BE'))).toEqual({ value: 'NL', events: 1 });
    });

    it('should leave a country text field that already holds the country name alone', async () => {
      expect(await fillWithControl('<label for="control">Country</label><input id="control" type="text" value="netherlands">')).toEqual({ value: 'netherlands', events: 0 });
    });

    it('should leave a state select that already holds the state alone', async () => {
      expect(await fillWithControl(select('State', [['', 'Choose'], ['NH', 'Noord-Holland'], ['ZH', 'Zuid-Holland']], 'NH'))).toEqual({ value: 'NH', events: 0 });
    });
  });

  describe('Selects with country codes', () => {
    // "Isle of Man" holds the title word "man" and the code "MW" (Malawi) reads as the Dutch "Mw.", so the list has a male and a female option.
    const titleLikeCountries = [['IM', 'Isle of Man'], ['MW', 'Malawi'], ['NL', 'Netherlands']];

    /**
     * An address form with a select of the given label and options (value, text), the first one selected.
     */
    const createForm = (label: string, options: string[][]): Document => new JSDOM(`<form>
      <label for="first">First name</label><input id="first" type="text">
      <label for="zip">Postcode</label><input id="zip" type="text">
      <label for="city">City</label><input id="city" type="text">
      <label for="control">${label}</label><select id="control">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select>
    </form>`, { url: 'https://shop.example/' }).window.document;

    it('should fill the country into a country select and not take it for the title', async () => {
      const document = createForm('Country', titleLikeCountries);
      const form = new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm();
      expect(form.genderField).toBeNull();
      await new IdentityFormFiller(form, vi.fn()).fillFields(createMockIdentity());
      expect((document.getElementById('control') as HTMLSelectElement).value).toBe('NL');
    });

    it('should not take a long list of country codes for the title', () => {
      const filler = Array.from({ length: 20 }, (_, index) => [`X${String.fromCharCode(65 + index)}`, `Country ${index}`]);
      const document = createForm('Dialing code', [...titleLikeCountries, ...filler]);
      expect(new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm().genderField).toBeNull();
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
