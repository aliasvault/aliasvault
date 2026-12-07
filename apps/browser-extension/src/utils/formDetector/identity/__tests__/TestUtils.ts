import { join } from 'path';

import { Gender } from '@aliasvault/models/identity';

import { createFormTestUtils, setupTestDOM, wasTriggerCalledFor } from '@/utils/formDetector/__tests__/TestUtils';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { type IdentityFormFields } from '@/utils/formDetector/identity/IdentityFormFields';
import type { IdentityFillData } from '@/utils/types/messaging/IdentityFill';

export enum FormField {
  FullName = 'fullName',
  FirstName = 'firstName',
  MiddleName = 'middleName',
  LastName = 'lastName',
  Company = 'company',
  Email = 'email',
  Phone = 'phone',
  AddressLine1 = 'addressLine1',
  AddressLine2 = 'addressLine2',
  HouseNumber = 'houseNumber',
  HouseNumberAddition = 'houseNumberAddition',
  PostalCode = 'postalCode',
  City = 'city',
  State = 'state',
  Country = 'country'
}

export const { createTestDom, setupFormTest, testField, testDetectedFieldType } = createFormTestUtils<IdentityFormFields, FormField>({
  testFormsDir: join(__dirname, 'test-forms'),
  /**
   * Create the identity form detector for a focused element.
   */
  createDetector: (document, focusedElement) => new IdentityFormDetector(document, focusedElement),
});

export { setupTestDOM, wasTriggerCalledFor };

/**
 * Create a mock identity form fields object with a text input for every field.
 */
export const createMockFormFields = (document: Document): IdentityFormFields => ({
  form: document.createElement('form'),
  fullNameField: document.createElement('input'),
  firstNameField: document.createElement('input'),
  middleNameField: document.createElement('input'),
  lastNameField: document.createElement('input'),
  companyField: document.createElement('input'),
  emailField: document.createElement('input'),
  emailConfirmField: null,
  phoneField: document.createElement('input'),
  addressLine1Field: document.createElement('input'),
  addressLine2Field: document.createElement('input'),
  houseNumberField: document.createElement('input'),
  houseNumberAdditionField: document.createElement('input'),
  postalCodeField: document.createElement('input'),
  cityField: document.createElement('input'),
  stateField: document.createElement('input'),
  countryField: document.createElement('input'),
  birthdateField: { single: document.createElement('input'), format: 'dd-mm-yyyy', day: null, month: null, year: null },
  genderField: null
});

/**
 * Create a mock identity with dummy values.
 */
export const createMockIdentity = (): IdentityFillData => ({
  gender: Gender.Female,
  birthDate: '1990-02-01',
  firstName: 'Jane',
  lastName: 'Doe',
  company: 'Example Inc.',
  email: 'jane@example.com',
  phone: '+31612345678',
  addressLine1: 'Kerkstraat 12A',
  addressLine2: 'Unit 4',
  postalCode: '1234 AB',
  city: 'Amsterdam',
  state: 'Noord-Holland',
  countryCode: 'NL',
  countryNames: ['Netherlands']
});
