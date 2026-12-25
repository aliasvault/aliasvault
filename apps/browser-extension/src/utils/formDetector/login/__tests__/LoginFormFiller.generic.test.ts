import { Gender } from '@aliasvault/models/identity';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { type LoginFormFields } from '../LoginFormFields';
import { LoginFormFiller } from '../LoginFormFiller';

import { setupTestDOM, createMockFormFields, createMockCredential, wasTriggerCalledFor, createDateSelects } from './TestUtils';

import type { Credential } from '@aliasvault/models/vault';

const { window } = new JSDOM('<!DOCTYPE html>');
global.HTMLSelectElement = window.HTMLSelectElement;
global.HTMLInputElement = window.HTMLInputElement;

describe('LoginFormFiller', () => {
  let mockTriggerInputEvents: ReturnType<typeof vi.fn<(element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void>>;
  let formFields: LoginFormFields;
  let formFiller: LoginFormFiller;
  let mockCredential: Credential;
  let document: Document;

  beforeEach(() => {
    const { document: doc } = setupTestDOM();
    document = doc;
    mockTriggerInputEvents = vi.fn<(element: HTMLInputElement | HTMLSelectElement, animate?: boolean) => void>();
    formFields = createMockFormFields(document);
    mockCredential = createMockCredential();
    formFiller = new LoginFormFiller(formFields, mockTriggerInputEvents);
  });

  describe('fillBasicFields', () => {
    it('should fill username', async () => {
      await formFiller.fillFields(mockCredential);

      expect(formFields.usernameField?.value).toBe('testuser');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.usernameField)).toBe(true);
    });

    it('should fill email and confirmation fields', async () => {
      formFields.emailConfirmField = document.createElement('input');

      await formFiller.fillFields(mockCredential);

      expect(formFields.emailField?.value).toBe('test@example.com');
      expect(formFields.emailConfirmField?.value).toBe('test@example.com');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.emailField)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.emailConfirmField)).toBe(true);
    });

    it('should use username as email when no email is provided and no username field exists', async () => {
      // Create a credential with an empty email string
      const credentialWithoutEmail = { ...mockCredential, Alias: { ...mockCredential.Alias, Email: '' } };
      formFields.usernameField = null;

      await formFiller.fillFields(credentialWithoutEmail);

      expect(formFields.emailField?.value).toBe('testuser');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.emailField)).toBe(true);
    });

    it('should fill password and confirmation fields', async () => {
      formFields.passwordConfirmField = document.createElement('input');

      await formFiller.fillFields(mockCredential);

      // Delay for 150ms to ensure the password field is filled as it uses a small delay between each character.
      await new Promise(resolve => setTimeout(resolve, 150));

      expect(formFields.passwordField?.value).toBe('testpass');
      expect(formFields.passwordConfirmField?.value).toBe('testpass');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.passwordField)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.passwordConfirmField)).toBe(true);
    });

    it('should fill name fields correctly', async () => {
      await formFiller.fillFields(mockCredential);

      expect(formFields.fullNameField?.value).toBe('John Doe');
      expect(formFields.firstNameField?.value).toBe('John');
      expect(formFields.lastNameField?.value).toBe('Doe');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.fullNameField)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.firstNameField)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.lastNameField)).toBe(true);
    });

    // Some pages reset other fields, or fail, on events for the value a field already has.
    it('should leave the fields that already hold their value alone', async () => {
      formFields.usernameField!.value = 'testuser';
      formFields.firstNameField!.value = 'John';
      formFields.lastNameField!.value = 'Someone else';

      await formFiller.fillFields(mockCredential);

      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.usernameField)).toBe(false);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.firstNameField)).toBe(false);
      expect(formFields.lastNameField?.value).toBe('Doe');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.lastNameField)).toBe(true);
    });
  });

  describe('locked fields', () => {
    it.each(['readonly', 'disabled'])('should keep the value of a %s email field and fill the other fields', async (attribute) => {
      formFields.emailField!.value = 'entered-before@example.com';
      formFields.emailField!.setAttribute(attribute, '');

      await formFiller.fillFields(mockCredential);

      expect(formFields.emailField?.value).toBe('entered-before@example.com');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.emailField)).toBe(false);
      expect(formFields.usernameField?.value).toBe('testuser');
      expect(formFields.passwordField?.value).toBe('testpass');
    });

    it('should keep the value of a field in a disabled fieldset', async () => {
      const fieldset = document.createElement('fieldset');
      fieldset.disabled = true;
      fieldset.append(formFields.firstNameField!);
      formFields.firstNameField!.value = 'Jane';

      await formFiller.fillFields(mockCredential);

      expect(formFields.firstNameField?.value).toBe('Jane');
    });

    it('should keep the value of a readonly input inside a custom element', async () => {
      const wrapper = document.createElement('x-text-field');
      const input = document.createElement('input');
      input.value = 'entered-before@example.com';
      input.readOnly = true;
      wrapper.append(input);
      formFields.emailField = wrapper as HTMLInputElement;

      await formFiller.fillFields(mockCredential);

      expect(input.value).toBe('entered-before@example.com');
    });

    // Some pages keep a field readonly until it gets focus, to stop the browser's own autofill.
    it('should fill an empty readonly field', async () => {
      formFields.passwordField!.readOnly = true;

      await formFiller.fillFields(mockCredential);

      expect(formFields.passwordField?.value).toBe('testpass');
    });

    it('should leave a disabled gender select alone', async () => {
      const select = document.createElement('select');
      select.add(new window.Option('Female', 'f') as unknown as HTMLOptionElement);
      select.add(new window.Option('Male', 'm') as unknown as HTMLOptionElement);
      select.disabled = true;
      formFields.genderField = { kind: 'select', control: select, options: { [Gender.Female]: select.options[0], [Gender.Male]: select.options[1] } };

      await formFiller.fillFields(mockCredential);

      expect(select.value).toBe('f');
    });
  });

  describe('fillBirthdateFields', () => {
    it('should fill single birthdate field with correct format', async () => {
      await formFiller.fillFields(mockCredential);

      expect(formFields.birthdateField.single?.value).toBe('1991-02-03');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, formFields.birthdateField.single)).toBe(true);
    });

    it('should handle different date formats (mm/dd/yyyy)', async () => {
      formFields.birthdateField.format = 'mm/dd/yyyy';
      await formFiller.fillFields(mockCredential);
      expect(formFields.birthdateField.single?.value).toBe('02/03/1991');
    });

    it('should handle different date formats (dd/mm/yyyy)', async () => {
      formFields.birthdateField.format = 'dd/mm/yyyy';
      await formFiller.fillFields(mockCredential);
      expect(formFields.birthdateField.single?.value).toBe('03/02/1991');
    });

    it('should handle different date formats (dd-mm-yyyy)', async () => {
      formFields.birthdateField.format = 'dd-mm-yyyy';
      await formFiller.fillFields(mockCredential);
      expect(formFields.birthdateField.single?.value).toBe('03-02-1991');
    });

    it('should handle different date formats (mm-dd-yyyy)', async () => {
      formFields.birthdateField.format = 'mm-dd-yyyy';
      await formFiller.fillFields(mockCredential);
      expect(formFields.birthdateField.single?.value).toBe('02-03-1991');
    });

    it('should fill the stored day in a time zone west of UTC', async () => {
      const originalTimeZone = process.env.TZ;
      process.env.TZ = 'America/New_York';
      try {
        await formFiller.fillFields(mockCredential);
        expect(formFields.birthdateField.single?.value).toBe('1991-02-03');
      } finally {
        process.env.TZ = originalTimeZone;
      }
    });

    it('should not fill a birth date that is not stored as YYYY-MM-DD', async () => {
      mockCredential.Alias.BirthDate = '03-02-1991';
      await formFiller.fillFields(mockCredential);
      expect(formFields.birthdateField.single?.value).toBe('');
    });

    it('should fill separate day/month/year select fields', async () => {
      const { daySelect, monthSelect, yearSelect } = createDateSelects(document);

      // Add month options (1-12)
      for (let i = 1; i <= 12; i++) {
        const option = document.createElement('option');
        const value = i.toString().padStart(2, '0');
        option.value = value;
        option.text = value;
        monthSelect.appendChild(option);
      }

      formFields.birthdateField = {
        single: null,
        format: 'dd/mm/yyyy',
        day: daySelect as unknown as HTMLInputElement,
        month: monthSelect as unknown as HTMLInputElement,
        year: yearSelect as unknown as HTMLInputElement
      };

      await formFiller.fillFields(mockCredential);

      expect(daySelect.value).toBe('03');
      expect(monthSelect.value).toBe('02');
      expect(yearSelect.value).toBe('1991');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, daySelect)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, monthSelect)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, yearSelect)).toBe(true);
    });
  });

  describe('fillGenderFields', () => {
    it('should fill gender select field', async () => {
      const selectElement = document.createElement('select');

      // Add options using createElement; the first one is shown until a gender is picked (a select that shows it already is left alone)
      const placeholderOption = document.createElement('option');
      placeholderOption.value = '';
      placeholderOption.text = 'Choose';
      selectElement.add(placeholderOption);

      const maleOption = document.createElement('option');
      maleOption.value = 'm';
      maleOption.text = 'Male';
      selectElement.add(maleOption);

      const femaleOption = document.createElement('option');
      femaleOption.value = 'f';
      femaleOption.text = 'Female';
      selectElement.add(femaleOption);

      formFields.genderField = { kind: 'select', control: selectElement, options: { [Gender.Male]: maleOption, [Gender.Female]: femaleOption } };

      await formFiller.fillFields(mockCredential);

      expect(selectElement.value).toBe('m');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, selectElement)).toBe(true);
    });

    it('should fill the other option of a gender select for gender Other', async () => {
      const selectElement = document.createElement('select');
      const options = [Gender.Female, Gender.Male, Gender.Other].map((gender, index) => {
        const option = document.createElement('option');
        [option.value, option.text] = [['f', 'Female'], ['m', 'Male'], ['nb', 'Non-binary']][index];
        selectElement.add(option);
        return [gender, option];
      });

      formFields.genderField = { kind: 'select', control: selectElement, options: Object.fromEntries(options) };
      mockCredential.Alias.Gender = Gender.Other;

      await formFiller.fillFields(mockCredential);

      expect(selectElement.value).toBe('nb');
    });

    it('should handle radio button gender fields', async () => {
      const maleRadio = document.createElement('input');
      maleRadio.type = 'radio';
      const femaleRadio = document.createElement('input');
      femaleRadio.type = 'radio';

      formFields.genderField = { kind: 'radio', control: maleRadio, options: { [Gender.Male]: maleRadio, [Gender.Female]: femaleRadio } };

      await formFiller.fillFields(mockCredential);

      expect(maleRadio.checked).toBe(true);
      expect(femaleRadio.checked).toBe(false);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, maleRadio)).toBe(true);
    });
  });
});