import { join } from 'path';

import { Gender } from '@aliasvault/models/identity';
import { it, expect } from 'vitest';

import { createFormTestUtils, setupTestDOM, wasTriggerCalledFor } from '@/utils/formDetector/__tests__/TestUtils';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { type LoginFormFields } from '@/utils/formDetector/login/LoginFormFields';

import type { Credential } from '@aliasvault/models/vault';

export enum FormField {
  Username = 'username',
  FirstName = 'firstName',
  LastName = 'lastName',
  FullName = 'fullName',
  Email = 'email',
  EmailConfirm = 'emailConfirm',
  Password = 'password',
  PasswordConfirm = 'passwordConfirm',
  BirthDate = 'birthdate',
  BirthDateFormat = 'birthdateFormat',
  BirthDay = 'birthdateDay',
  BirthMonth = 'birthdateMonth',
  BirthYear = 'birthdateYear',
  Gender = 'gender',
  GenderMale = 'genderMale',
  GenderFemale = 'genderFemale',
  GenderOther = 'genderOther',
  Totp = 'totp'
}

export const { createTestDom, setupFormTest, testField, testDetectedFieldType } = createFormTestUtils<LoginFormFields, FormField>({
  testFormsDir: join(__dirname, 'test-forms'),
  /**
   * Create the login form detector for a focused element.
   */
  createDetector: (document, focusedElement) => new LoginFormDetector(document, focusedElement),
  nestedFields: {
    [FormField.BirthDate]: ['birthdateField', 'single'],
    [FormField.BirthDay]: ['birthdateField', 'day'],
    [FormField.BirthMonth]: ['birthdateField', 'month'],
    [FormField.BirthYear]: ['birthdateField', 'year'],
    [FormField.Gender]: ['genderField', 'field'],
    [FormField.GenderMale]: ['genderField', 'radioButtons', 'male'],
    [FormField.GenderFemale]: ['genderField', 'radioButtons', 'female'],
    [FormField.GenderOther]: ['genderField', 'radioButtons', 'other'],
  },
});

export { setupTestDOM, wasTriggerCalledFor };

/**
 * Creates a test document with the specified title and URL.
 * This is used for testing service name extraction.
 */
export const createTestDocument = (title: string, url: string) : { document: Document, location: Location } => {
  const dom = createTestDom('empty.html');
  const document = dom.window.document;

  // Set the title
  document.title = title;

  // Create a proper Location object
  const location = {
    href: url,
    origin: new URL(url).origin,
    protocol: new URL(url).protocol,
    host: new URL(url).host,
    hostname: new URL(url).hostname,
    port: new URL(url).port,
    pathname: new URL(url).pathname,
    search: new URL(url).search,
    hash: new URL(url).hash,
    ancestorOrigins: {} as DOMStringList,
  } as Location;

  return { document, location };
};

/**
 * Test the birthdate format.
 */
export const testBirthdateFormat = (expectedFormat: string, htmlFile: string, focusedElementId: string) : void => {
  it('should detect correct birthdate format', () => {
    const { result } = setupFormTest(htmlFile, focusedElementId);
    expect(result?.birthdateField.format).toBe(expectedFormat);
  });
};

/**
 * Create a mock form fields object with dummy form element instances.
 */
export const createMockFormFields = (document: Document): LoginFormFields => ({
  form: document.createElement('form'),
  usernameField: document.createElement('input'),
  passwordField: document.createElement('input'),
  passwordConfirmField: document.createElement('input'),
  emailField: document.createElement('input'),
  emailConfirmField: document.createElement('input'),
  fullNameField: document.createElement('input'),
  firstNameField: document.createElement('input'),
  lastNameField: document.createElement('input'),
  birthdateField: {
    single: document.createElement('input'),
    format: 'yyyy-mm-dd',
    day: null,
    month: null,
    year: null
  },
  genderField: {
    type: 'select',
    field: document.createElement('select')
  },
  totpField: null
});

/**
 * Create a mock credential object with dummy values.
 */
export const createMockCredential = (): Credential => ({
  Id: '123',
  Username: 'testuser',
  Password: 'testpass',
  ServiceName: 'Test Service',
  Alias: {
    FirstName: 'John',
    LastName: 'Doe',
    BirthDate: '1991-02-03',
    Gender: Gender.Male,
    Email: 'test@example.com',
  }
});

/**
 * Create date select elements.
 */
export const createDateSelects = (document: Document) : { daySelect: HTMLSelectElement, monthSelect: HTMLSelectElement, yearSelect: HTMLSelectElement } => {
  const daySelect = document.createElement('select');
  const monthSelect = document.createElement('select');
  const yearSelect = document.createElement('select');

  // Add day options (1-31)
  for (let i = 1; i <= 31; i++) {
    const option = document.createElement('option');
    const value = i.toString().padStart(2, '0');
    option.value = value;
    option.text = value;
    daySelect.appendChild(option);
  }

  // Add year options (1900-2024)
  for (let i = 1900; i <= 2024; i++) {
    const option = document.createElement('option');
    option.value = i.toString();
    option.text = i.toString();
    yearSelect.appendChild(option);
  }

  return { daySelect, monthSelect, yearSelect };
};
