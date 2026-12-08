import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { detectFieldTypes } from '@/utils/formDetector/FieldTypeDetection';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import type { IdentityFormFields } from '@/utils/formDetector/identity/IdentityFormFields';
import { IdentityFormFiller } from '@/utils/formDetector/identity/IdentityFormFiller';
import type { IdentityFillData } from '@/utils/types/messaging/IdentityFill';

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

  /** An identity with a US address. */
  const usIdentity = (): IdentityFillData => ({ ...createMockIdentity(), addressLine1: '24 Main Street', addressLine2: 'Apt 2B', city: 'Newark', postalCode: '10960', state: 'New York', countryCode: 'US', countryNames: ['United States'] });

  describe('English identity form 3 detection (state select that only shows for a country with states)', () => {
    const htmlFile = 'en-identity-form3.html';

    testField(FormField.Email, 'wt-formfield-input-email', htmlFile);
    testField(FormField.FullName, 'wt-formfield-input-name', htmlFile);
    testField(FormField.Country, 'wt-formfield-select-country', htmlFile);
    testField(FormField.State, 'wt-formfield-select-state', htmlFile);

    // The page shows the state select once the fill picked the United States, after the fields were detected.
    it('should fill the state select that shows after the country is picked', async () => {
      const document = createTestDom(htmlFile).window.document;
      const stateRow = (document.getElementById('wt-formfield-select-state') as HTMLElement).closest('.wt-display-flex-xs') as HTMLElement;
      const cityRow = (document.getElementById('wt-formfield-input-city') as HTMLElement).closest('.wt-display-flex-xs') as HTMLElement;
      const country = document.getElementById('wt-formfield-select-country') as HTMLSelectElement;
      stateRow.remove();
      country.value = 'NL';
      country.addEventListener('change', () => {
        if (country.value === 'US') {
          cityRow.after(stateRow);
        }
      });

      const name = document.getElementById('wt-formfield-input-name') as HTMLElement;
      const form = new IdentityFormDetector(document, name).getForm();
      expect(form.stateField).toBeNull();

      /**
       * Trigger the change event the page listens to.
       */
      const triggerInputEvents = (element: HTMLElement): boolean => element.dispatchEvent(new document.defaultView!.Event('change'));

      /**
       * Detect the form again, as the content script does.
       */
      const redetect = (): IdentityFormFields => new IdentityFormDetector(document, name).getForm();
      await new IdentityFormFiller(form, triggerInputEvents, { redetect }).fillFields(usIdentity());
      expect(country.value).toBe('US');
      expect((document.getElementById('wt-formfield-select-state') as HTMLSelectElement).value).toBe('NY');
    });
  });

  describe('English identity form 4 detection (billing address below a card, state select named "County")', () => {
    const htmlFile = 'en-identity-form4.html';

    // The "Address 1" field has the class "street-address-2-field": its label and name decide.
    testField(FormField.AddressLine1, 'billing-street-name', htmlFile);
    testField(FormField.AddressLine2, 'billing-address-line-2', htmlFile);
    testField(FormField.City, 'billing-town-city', htmlFile);
    testField(FormField.State, 'billing-state-province', htmlFile);
    testField(FormField.PostalCode, 'billing-post-zip-code', htmlFile);
    testField(FormField.Country, 'billing-country', htmlFile);

    // The state options read "NY - New York".
    it('should fill the address lines and pick the state by its name', async () => {
      const document = createTestDom(htmlFile).window.document;
      const form = new IdentityFormDetector(document, document.getElementById('billing-town-city') as HTMLElement).getForm();
      await new IdentityFormFiller(form, vi.fn()).fillFields(usIdentity());

      /**
       * The value of the field with the given id.
       */
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement).value;
      expect([value('billing-street-name'), value('billing-address-line-2'), value('billing-state-province'), value('billing-country')]).toEqual(['24 Main Street', 'Apt 2B', 'NY', 'US']);
    });
  });

  describe('A street field that shows after the postal code lookup', () => {
    // The fields of the first round still count in the second one: the street that shows then gets no house number.
    it('should fill the street without the house number the first round already filled', async () => {
      const { document } = new JSDOM(`<form>
        <label for="first">First name</label><input id="first" name="firstname" type="text">
        <label for="last">Last name</label><input id="last" name="lastname" type="text">
        <label for="zip">Postal code</label><input id="zip" type="text">
        <label for="number">House number</label><input id="number" type="text">
        <div id="lookup" style="display:none">
          <label for="street">Street</label><input id="street" type="text">
          <label for="city">City</label><input id="city" type="text">
        </div>
      </form>`, { url: 'https://example.com/' }).window;
      const first = document.getElementById('first') as HTMLElement;

      /**
       * The value of the input with the id.
       */
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement).value;

      /**
       * Show the street and city once the house number is filled, like a postal code lookup.
       */
      const triggerInputEvents = (element: HTMLElement): void => {
        if (element.id === 'number') {
          (document.getElementById('lookup') as HTMLElement).style.display = '';
        }
      };

      /**
       * Detect the form again, as the content script does.
       */
      const redetect = (): IdentityFormFields => new IdentityFormDetector(document, first).getForm();
      const identity = { ...createMockIdentity(), addressLine1: 'Main Street 12A', addressLine2: undefined };
      await new IdentityFormFiller(redetect(), triggerInputEvents, { redetect }).fillFields(identity);
      expect([value('first'), value('number'), value('street'), value('city')]).toEqual(['Jane', '12A', 'Main Street', 'Amsterdam']);
    });
  });

  describe('A birth date field next to a city field that shows after the postal code lookup', () => {
    // Its label ("Date of birth" in Dutch) holds a German word for city; a field named as a birth date is never another field.
    it('should be the birth date, not the city', () => {
      const { document } = new JSDOM(`<form>
        <label for="first">Voornaam</label><input id="first" name="firstname" type="text">
        <label for="zip">Postcode</label><input id="zip" name="zip" type="text">
        <label for="number">Huisnummer</label><input id="number" name="housenumber" type="text">
        <label for="birthdate">Geboortedatum</label><input id="birthdate" name="field7" type="text">
        <div style="display:none"><label for="city">Plaats</label><input id="city" name="city" type="text"></div>
      </form>`, { url: 'https://example.com/' }).window;
      const form = new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).getForm();
      expect(form.cityField).toBeNull();
      expect(form.birthdateField.single?.id).toBe('birthdate');
    });
  });

  describe('Name fields named only by their labels', () => {
    it('should find the first and the last name', () => {
      const { document } = new JSDOM(`<form>
        <label for="f1">First name</label><input id="f1" type="text">
        <label for="f2">Last name</label><input id="f2" type="text">
        <label for="zip">Postal code</label><input id="zip" type="text">
        <label for="city">City</label><input id="city" type="text">
      </form>`, { url: 'https://example.com/' }).window;
      const form = new IdentityFormDetector(document, document.getElementById('f1') as HTMLElement).getForm();
      expect([form.firstNameField?.id, form.lastNameField?.id]).toEqual(['f1', 'f2']);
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

  describe('A checkout word next to punctuation', () => {
    it.each(['Payment:', 'Shipping/Billing', 'Continue to payment.'])('should see "%s" as a checkout word', (text) => {
      const { document } = new JSDOM(`<form><h2>${text}</h2>
        <label for="first">First name</label><input id="first" name="firstname" type="text">
        <label for="email">Email</label><input id="email" type="email">
      </form>`, { url: 'https://shop.example/' }).window;
      expect(new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).isCheckout()).toBe(true);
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

    // The email fields open the popup on every focus, like a login's email field; only name and address fields have a limit.
    it('should count as an email field, like the email field itself', () => {
      const { document } = createForm(emailAndConfirm);
      expect(new IdentityFormDetector(document, document.getElementById('email2') as HTMLElement).isEmailField()).toBe(true);
      expect(new IdentityFormDetector(document, document.getElementById('first') as HTMLElement).isEmailField()).toBe(false);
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

    it('should leave a text field that already holds the value alone', async () => {
      expect(await fillWithControl('<label for="control">Phone</label><input id="control" type="tel" value="+31612345678">')).toEqual({ value: '+31612345678', events: 0 });
    });

    it('should set a text field that holds another value', async () => {
      expect(await fillWithControl('<label for="control">Phone</label><input id="control" type="tel" value="+31600000000">')).toEqual({ value: '+31612345678', events: 1 });
    });

    it('should leave a country text field that already holds the country name alone', async () => {
      expect(await fillWithControl('<label for="control">Country</label><input id="control" type="text" value="netherlands">')).toEqual({ value: 'netherlands', events: 0 });
    });

    it('should leave a state select that already holds the state alone', async () => {
      expect(await fillWithControl(select('State', [['', 'Choose'], ['NH', 'Noord-Holland'], ['ZH', 'Zuid-Holland']], 'NH'))).toEqual({ value: 'NH', events: 0 });
    });
  });

  describe('Selects with country codes', () => {
    // "Isle of Man" holds the title word "man" and the code "MW" (Malawi) reads as a Dutch "Mrs.", so the list has a male and a female option.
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
