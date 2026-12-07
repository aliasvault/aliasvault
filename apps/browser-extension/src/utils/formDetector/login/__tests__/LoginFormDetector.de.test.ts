import { describe, expect, it } from 'vitest';

import { LoginFormDetector } from '../LoginFormDetector';

import { FormField, testBirthdateFormat, testField, createTestDom } from './TestUtils';

describe('LoginFormDetector German tests', () => {
  it('contains tests for German form field detection', () => {
    expect(true).toBe(true);
  });

  describe('German login form 1 detection (o2 business / Salesforce Lightning)', () => {
    const htmlFile = 'de-login-form1.html';

    /*
     * The visible label ("Username:" in German) sits at the wrapper level with
     * for="username" while the actual input id is "input-17". The label that
     * does match (for="input-17") is nested deeper but contains only empty
     * <slot> elements. Detection must look past the empty nested label to
     * the visible outer one.
     */
    testField(FormField.Username, 'input-17', htmlFile);
    testField(FormField.Password, 'input-18', htmlFile);

    it('should detect the form as a login form', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;
      const formDetector = new LoginFormDetector(document);
      expect(formDetector.containsLoginForm()).toBe(true);
    });
  });

  describe('German registration form 1 detection', () => {
    const htmlFile = 'de-registration-form1.html';

    testField(FormField.Username, 'benutzername', htmlFile);
    testField(FormField.Email, 'email', htmlFile);
    testField(FormField.Password, 'passwort', htmlFile);
    testField(FormField.PasswordConfirm, 'passwort2', htmlFile);
    testField(FormField.FirstName, 'vorname', htmlFile);
    testField(FormField.LastName, 'nachname', htmlFile);
    testField(FormField.BirthDate, 'geburtsdatum', htmlFile);
    testBirthdateFormat('dd.mm.yyyy', htmlFile, 'geburtsdatum');
    testField(FormField.GenderMale, 'geschlecht-m', htmlFile);
    testField(FormField.GenderFemale, 'geschlecht-w', htmlFile);
    testField(FormField.GenderOther, 'geschlecht-d', htmlFile);
  });
});
