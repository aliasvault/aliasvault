import { describe, it, expect } from 'vitest';

import { getFieldTexts } from '@/utils/formDetector/FieldDescription';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';

import { LoginFormDetector } from '../LoginFormDetector';

import { createTestDom } from './TestUtils';

describe('LoginFormDetector - Field Exclusion Patterns', () => {
  describe('Real-world scenario: Admin panel with search', () => {
    const htmlFile = 'exclusion-admin-panel.html';

    it('should not trigger autofill on "Search users..." field in admin panel', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const searchInput = document.getElementById('search');
      const formDetector = new LoginFormDetector(document, searchInput as HTMLElement);

      // Should not detect as login form (this is the main use case from the user's issue)
      expect(formDetector.containsLoginForm()).toBe(false);
    });
  });

  describe('Real-world scenario: Settings page with token fields', () => {
    const htmlFile = 'exclusion-settings-tokens.html';

    it('should not trigger TOTP autofill on refresh token lifetime field', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const tokenInput = document.getElementById('refreshTokenShort');
      const formDetector = new LoginFormDetector(document, tokenInput as HTMLElement);

      // Should not detect as TOTP form (token fields in settings are not TOTP codes)
      expect(formDetector.containsLoginForm()).toBe(false);
      expect(formDetector.getDetectedFieldType()).toBeNull();
    });

    it('should not trigger TOTP autofill on access token lifetime field', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const tokenInput = document.getElementById('accessTokenLifetime');
      const formDetector = new LoginFormDetector(document, tokenInput as HTMLElement);

      // Should not detect as TOTP form
      expect(formDetector.containsLoginForm()).toBe(false);
      expect(formDetector.getDetectedFieldType()).toBeNull();
    });
  });

  describe('Real-world scenario: Test/widget tokenfield containing "token"', () => {
    const htmlFile = 'exclusion-test-tokenfield.html';

    it('should not detect a "test-tokenfield" widget input as TOTP', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const widgetInput = document.getElementById('active-input');
      const formDetector = new LoginFormDetector(document, widgetInput as HTMLElement);

      /*
       * The TOTP include pattern matches "token" via substring, which would otherwise
       * hit the "test-tokenfield-input" class. The per-field exclude ('test') vetoes
       * it, so this widget should not be classified as a 2FA field.
       */
      expect(formDetector.containsLoginForm()).toBe(false);
      expect(formDetector.getDetectedFieldType()).toBeNull();
    });

    it('should not detect the placeholder editor input as TOTP either', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const placeholderInput = document.getElementById('placeholder-input');
      const formDetector = new LoginFormDetector(document, placeholderInput as HTMLElement);

      expect(formDetector.containsLoginForm()).toBe(false);
      expect(formDetector.getDetectedFieldType()).toBeNull();
    });
  });

  /*
   * Exclusion words appearing in surrounding text (placeholder "Enter your configuration password")
   * must not veto a field that carries explicit credential signals (type="password" / autocomplete="current-password").
   */
  describe('Real-world scenario: "Load Configuration" dialog with password field', () => {
    const htmlFile = 'exclusion-config-password-dialog.html';

    it('should detect the dialog as a login form despite "configuration" placeholders', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const passwordInput = document.getElementById('password');
      const formDetector = new LoginFormDetector(document, passwordInput as HTMLElement);

      expect(formDetector.containsLoginForm()).toBe(true);
    });

    it('should trigger autofill when clicking the type="password" field', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const passwordInput = document.getElementById('password');
      const formDetector = new LoginFormDetector(document, passwordInput as HTMLElement);

      expect(formDetector.getDetectedFieldType()).toBe(DetectedFieldType.Login);

      const form = formDetector.getForm();
      expect(form?.passwordField).toBe(passwordInput);
    });

    it('should detect the login form when focusing the UUID field too', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const uuidInput = document.getElementById('uuid');
      const formDetector = new LoginFormDetector(document, uuidInput as HTMLElement);

      expect(formDetector.containsLoginForm()).toBe(true);
    });
  });

  // A labelled select widget whose aria-describedby points at its selected option "One user".
  describe('Real-world scenario: helpdesk request form with a select widget', () => {
    const htmlFile = 'exclusion-helpdesk-combobox.html';

    it('should not trigger autofill on the combobox', () => {
      const document = createTestDom(htmlFile).window.document;
      const combobox = document.getElementById('customfield_10063') as HTMLElement;

      const formDetector = new LoginFormDetector(document, combobox);
      expect(formDetector.containsLoginForm()).toBe(false);
      expect(formDetector.getDetectedFieldType()).toBeNull();
      expect(new IdentityFormDetector(document, combobox).getDetectedFieldType()).toBeNull();
    });

    it('should read the aria-describedby texts only for a field without a label', () => {
      const document = createTestDom(htmlFile).window.document;
      const combobox = document.getElementById('customfield_10063') as HTMLElement;
      expect(getFieldTexts(combobox, [])).not.toContain('one user');

      document.querySelector('label[for="customfield_10063"]')?.remove();
      expect(getFieldTexts(combobox, [])).toContain('one user');
    });
  });

  describe('Exclusion patterns should not affect legitimate login fields', () => {
    const htmlFile = 'exclusion-legitimate-login.html';

    it('should still detect username field in a real login form', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const usernameInput = document.getElementById('username');
      const formDetector = new LoginFormDetector(document, usernameInput as HTMLElement);

      // Should detect as login form
      expect(formDetector.containsLoginForm()).toBe(true);

      // Should detect username field
      const form = formDetector.getForm();
      expect(form?.usernameField).toBe(usernameInput);
    });

    it('should still detect email field in a real login form', () => {
      const dom = createTestDom(htmlFile);
      const document = dom.window.document;

      const emailInput = document.getElementById('email');
      const formDetector = new LoginFormDetector(document, emailInput as HTMLElement);

      // Should detect as login form
      expect(formDetector.containsLoginForm()).toBe(true);

      // Should detect email field
      const form = formDetector.getForm();
      expect(form?.emailField).toBe(emailInput);
    });
  });
});
