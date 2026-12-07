import { describe } from 'vitest';

import { DetectedFieldType } from '@/utils/formDetector/FormFields';

import { FormField, testDetectedFieldType, testField } from './TestUtils';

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

    // The email field stays a login field, and the card fields are the card detector's.
    testDetectedFieldType('email', htmlFile, null);
    testDetectedFieldType('cc-name', htmlFile, null);
  });

  describe('Forms that are no identity form', () => {
    // A name field without an address next to it belongs to a registration form.
    testDetectedFieldType('register-name', 'en-identity-form1.html', null);
  });
});
