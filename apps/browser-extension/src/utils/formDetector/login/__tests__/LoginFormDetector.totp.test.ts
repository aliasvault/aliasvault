import { readFileSync } from 'fs';
import { join } from 'path';

import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it } from 'vitest';

import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { findSplitTotpInputs } from '@/utils/formDetector/login/SplitTotpInputs';

import { FormField, testField, createTestDom } from './TestUtils';

describe('LoginFormDetector TOTP tests', () => {
  it('contains tests for TOTP field detection', () => {
    /**
     * This test suite uses testField() helper function
     * to test TOTP/2FA field detection for various forms.
     * The actual test implementations are in the helper functions.
     * This test is just to ensure the test suite is working and to satisfy the linter.
     */
    expect(true).toBe(true);
  });

  describe('English TOTP form 1 detection', () => {
    const htmlFile = 'en-totp-form1.html';

    testField(FormField.Totp, 'otp', htmlFile);
  });

  describe('English TOTP form 2 detection (Nintendo style)', () => {
    const htmlFile = 'en-totp-form2.html';

    testField(FormField.Totp, 'two-fa-challenge-authenticator_pc_input_0', htmlFile);
  });

  describe('English TOTP form 3 detection (Google Authenticator style)', () => {
    const htmlFile = 'en-totp-form3.html';

    testField(FormField.Totp, 'google_code', htmlFile);
  });

  describe('English TOTP form 4 detection (Organizr style)', () => {
    const htmlFile = 'en-totp-form4.html';

    testField(FormField.Totp, 'tfaCode', htmlFile);
  });

  describe('English TOTP form 5 detection (Zenarmor OTP input)', () => {
    const htmlFile = 'en-totp-form5.html';

    testField(FormField.Totp, 'otp-input-0', htmlFile);
  });

  describe('English TOTP form 6 detection (Bitwarden Community)', () => {
    const htmlFile = 'en-totp-form6.html';

    testField(FormField.Totp, 'login-second-factor', htmlFile);
  });

  describe('English TOTP form 7 detection (Riot Games)', () => {
    const htmlFile = 'en-totp-form7.html';

    testField(FormField.Totp, 'riot-mfa-0', htmlFile);
  });

  describe('English TOTP form 8 detection (MFA Authenticator Add)', () => {
    const htmlFile = 'en-totp-form8.html';

    testField(FormField.Totp, 'code', htmlFile);
  });

  describe('English TOTP form 9 detection (InfinityFree 2FA Setup)', () => {
    const htmlFile = 'en-totp-form9.html';

    testField(FormField.Totp, 'code', htmlFile);
  });

  describe('English TOTP form 10 detection (InfinityFree 2FA Challenge)', () => {
    const htmlFile = 'en-totp-form10.html';

    testField(FormField.Totp, 'code', htmlFile);
  });

  describe('English TOTP form 11 detection (Microsoft Entra ID 2FA)', () => {
    const htmlFile = 'en-totp-form11.html';
    let document: Document;
    let formDetector: LoginFormDetector;

    beforeEach(() => {
      const dom = createTestDom(htmlFile);
      document = dom.window.document;
    });

    testField(FormField.Totp, 'idTxtBx_SAOTCC_OTC', htmlFile);

    it('should detect the 2FA code input field as TOTP', () => {
      const totpInput = document.getElementById('idTxtBx_SAOTCC_OTC') as HTMLInputElement;
      expect(totpInput).toBeTruthy();

      formDetector = new LoginFormDetector(document, totpInput);

      const detectedType = formDetector.getDetectedFieldType();
      expect(detectedType).toBe(DetectedFieldType.Totp);
    });

    it('should find the TOTP field when searching from form', () => {
      formDetector = new LoginFormDetector(document, document.body);

      const form = formDetector.getForm();
      expect(form?.totpField).toBeTruthy();
      expect(form?.totpField?.id).toBe('idTxtBx_SAOTCC_OTC');
    });

    it('should detect TOTP field with maxlength=6', () => {
      const totpInput = document.getElementById('idTxtBx_SAOTCC_OTC') as HTMLInputElement;
      expect(totpInput.maxLength).toBe(6);
      expect(totpInput.type).toBe('tel');
    });

    it('should recognize form contains login fields for TOTP', () => {
      formDetector = new LoginFormDetector(document, document.body);

      const containsLogin = formDetector.containsLoginForm();
      expect(containsLogin).toBe(true);
    });
  });

  describe('English TOTP form 12 detection (2FA Code with authenticator)', () => {
    const htmlFile = 'en-totp-form12.html';
    let document: Document;
    let formDetector: LoginFormDetector;

    beforeEach(() => {
      const dom = createTestDom(htmlFile);
      document = dom.window.document;
    });

    testField(FormField.Totp, 'code', htmlFile);

    it('should detect the 2FA code input field as TOTP', () => {
      const totpInput = document.getElementById('code') as HTMLInputElement;
      expect(totpInput).toBeTruthy();

      formDetector = new LoginFormDetector(document, totpInput);

      const detectedType = formDetector.getDetectedFieldType();
      expect(detectedType).toBe(DetectedFieldType.Totp);
    });

    it('should find the TOTP field when searching from form', () => {
      formDetector = new LoginFormDetector(document, document.body);

      const form = formDetector.getForm();
      expect(form?.totpField).toBeTruthy();
      expect(form?.totpField?.id).toBe('code');
    });
  });

  describe('English TOTP form 13 detection (nic.vi - generic name="key" maxlength=6)', () => {
    const htmlFile = 'en-totp-form13.html';
    let document: Document;
    let formDetector: LoginFormDetector;

    beforeEach(() => {
      const dom = createTestDom(htmlFile);
      document = dom.window.document;
    });

    testField(FormField.Totp, 'key', htmlFile);

    it('should detect the code input field as TOTP when focused', () => {
      const totpInput = document.getElementById('key') as HTMLInputElement;
      expect(totpInput).toBeTruthy();

      formDetector = new LoginFormDetector(document, totpInput);

      const detectedType = formDetector.getDetectedFieldType();
      expect(detectedType).toBe(DetectedFieldType.Totp);
    });

    it('should find the TOTP field when searching from form', () => {
      formDetector = new LoginFormDetector(document, document.body);

      const form = formDetector.getForm();
      expect(form?.totpField).toBeTruthy();
      expect(form?.totpField?.id).toBe('key');
    });
  });

  describe('English TOTP form 14 detection (2FA field sharing classes with login fields)', () => {
    const htmlFile = 'en-totp-form14.html';
    let document: Document;
    let formDetector: LoginFormDetector;

    beforeEach(() => {
      const dom = createTestDom(htmlFile);
      document = dom.window.document;
    });

    testField(FormField.Totp, 'totp', htmlFile);

    /*
     * The 2FA input shares the "login-text-input login-input" classes with the username and
     * password inputs, which matches the generic "login" username pattern. Its own name/id
     * says "totp", so it must still be classified as a TOTP field and not as a credential field.
     */
    it('should detect the 2FA code input field as TOTP and not as username', () => {
      const totpInput = document.getElementById('totp') as HTMLInputElement;
      expect(totpInput).toBeTruthy();

      formDetector = new LoginFormDetector(document, totpInput);

      const detectedType = formDetector.getDetectedFieldType();
      expect(detectedType).toBe(DetectedFieldType.Totp);
    });

    it('should still detect the username field in the same form as username', () => {
      const usernameInput = document.getElementById('username') as HTMLInputElement;
      expect(usernameInput).toBeTruthy();

      formDetector = new LoginFormDetector(document, usernameInput);

      const detectedType = formDetector.getDetectedFieldType();
      expect(detectedType).toBe(DetectedFieldType.Username);
    });

    it('should recognize the form as a login form', () => {
      formDetector = new LoginFormDetector(document, document.body);

      expect(formDetector.containsLoginForm()).toBe(true);
    });
  });

  describe('English TOTP form 15 detection (split boxes without inputmode)', () => {
    const htmlFile = 'en-totp-form15.html';
    let document: Document;

    beforeEach(() => {
      const dom = createTestDom(htmlFile);
      document = dom.window.document;
    });

    testField(FormField.Totp, 'pincode-1', htmlFile);

    it('should detect every box as TOTP, not only the first', () => {
      for (let i = 1; i <= 6; i++) {
        const box = document.getElementById(`pincode-${i}`) as HTMLInputElement;
        expect(new LoginFormDetector(document, box).getDetectedFieldType()).toBe(DetectedFieldType.Totp);
      }
    });

    it('should find all six boxes in order from any box', () => {
      const expectedIds = ['pincode-1', 'pincode-2', 'pincode-3', 'pincode-4', 'pincode-5', 'pincode-6'];
      for (const id of expectedIds) {
        const boxes = findSplitTotpInputs(document.getElementById(id) as HTMLInputElement, 6);
        expect(boxes?.map(box => box.id)).toEqual(expectedIds);
      }
    });

    it('should not treat the boxes as a split group for a code of a different length', () => {
      expect(findSplitTotpInputs(document.getElementById('pincode-1') as HTMLInputElement, 8)).toBeNull();
    });

    it('should not treat the hidden token field as a split box', () => {
      expect(findSplitTotpInputs(document.getElementById('token') as HTMLInputElement, 6)).toBeNull();
    });
  });

  describe('Dutch TOTP form 1 detection (password and TOTP code on the same form)', () => {
    const htmlFile = 'nl-totp-form1.html';
    const passwordId = 'request_totp_with_password_form_password';
    const totpId = 'request_totp_with_password_form_totp_token';
    let document: Document;

    beforeEach(() => {
      document = createTestDom(htmlFile).window.document;
    });

    testField(FormField.Password, passwordId, htmlFile);
    testField(FormField.Totp, totpId, htmlFile);

    it('should detect the password field as password even though its id contains "totp"', () => {
      const passwordInput = document.getElementById(passwordId) as HTMLInputElement;
      expect(new LoginFormDetector(document, passwordInput).getDetectedFieldType()).toBe(DetectedFieldType.Password);
    });

    it('should detect the code field as TOTP', () => {
      const totpInput = document.getElementById(totpId) as HTMLInputElement;
      expect(new LoginFormDetector(document, totpInput).getDetectedFieldType()).toBe(DetectedFieldType.Totp);
    });

    it('should keep both detections after the original autocomplete moved to data-av-autocomplete', () => {
      for (const input of document.querySelectorAll<HTMLInputElement>('input[autocomplete]')) {
        input.setAttribute('data-av-autocomplete', input.getAttribute('autocomplete')!);
        input.setAttribute('autocomplete', 'off');
      }

      const passwordInput = document.getElementById(passwordId) as HTMLInputElement;
      const totpInput = document.getElementById(totpId) as HTMLInputElement;
      expect(new LoginFormDetector(document, passwordInput).getDetectedFieldType()).toBe(DetectedFieldType.Password);
      expect(new LoginFormDetector(document, totpInput).getDetectedFieldType()).toBe(DetectedFieldType.Totp);
    });

    it('should find both fields when searching from the form', () => {
      const form = new LoginFormDetector(document, document.body).getForm();
      expect(form?.passwordField?.id).toBe(passwordId);
      expect(form?.totpField?.id).toBe(totpId);
    });
  });

  describe('Single code fields are not split groups', () => {
    it('should return null for a regular TOTP field', () => {
      const document = createTestDom('en-totp-form1.html').window.document;
      expect(findSplitTotpInputs(document.getElementById('otp') as HTMLInputElement, 6)).toBeNull();
    });

    it('should find the split group of the Riot Games form', () => {
      const document = createTestDom('en-totp-form7.html').window.document;
      const boxes = findSplitTotpInputs(document.getElementById('riot-mfa-3') as HTMLInputElement, 6);
      expect(boxes?.map(box => box.id)).toEqual(['riot-mfa-0', 'riot-mfa-1', 'riot-mfa-2', 'riot-mfa-3', 'riot-mfa-4', 'riot-mfa-5']);
    });
  });

  describe('Email verification form should NOT be detected as TOTP', () => {
    it('should NOT detect English email verification form as TOTP', () => {
      const htmlFile = 'en-email-verification-form1.html';
      const html = readFileSync(join(__dirname, 'test-forms', htmlFile), 'utf-8');
      const dom = new JSDOM(html, {
        url: 'http://localhost',
        runScripts: 'dangerously',
        resources: 'usable'
      });
      const document = dom.window.document;

      // Set focus on the first input
      const focusedElement = document.getElementById('email-verify-0');
      if (!focusedElement) {
        throw new Error('Focus element not found in test HTML');
      }

      // Create a new form detector with the focused element
      const formDetector = new LoginFormDetector(document, focusedElement);
      const result = formDetector.getForm();

      /*
       * The form should NOT be detected at all (null) or at least totpField should be null
       * because this is an email verification form, not a TOTP/2FA form
       */
      expect(result?.totpField).toBeNull();
    });

    it('should NOT detect Dutch email verification form as TOTP', () => {
      const htmlFile = 'nl-email-verification-form1.html';
      const html = readFileSync(join(__dirname, 'test-forms', htmlFile), 'utf-8');
      const dom = new JSDOM(html, {
        url: 'http://localhost',
        runScripts: 'dangerously',
        resources: 'usable'
      });
      const document = dom.window.document;

      // Set focus on the first input
      const focusedElement = document.getElementById('nl-verify-0');
      if (!focusedElement) {
        throw new Error('Focus element not found in test HTML');
      }

      // Create a new form detector with the focused element
      const formDetector = new LoginFormDetector(document, focusedElement);
      const result = formDetector.getForm();

      // The form should not be detected as TOTP because it's a Dutch email verification form
      expect(result?.totpField).toBeNull();
    });

    it('should NOT detect Riot Games email code form as TOTP', () => {
      const htmlFile = 'en-email-verification-form2.html';
      const html = readFileSync(join(__dirname, 'test-forms', htmlFile), 'utf-8');
      const dom = new JSDOM(html, {
        url: 'http://localhost',
        runScripts: 'dangerously',
        resources: 'usable'
      });
      const document = dom.window.document;

      // Set focus on the first input
      const focusedElement = document.getElementById('email-code-0');
      if (!focusedElement) {
        throw new Error('Focus element not found in test HTML');
      }

      // Create a new form detector with the focused element
      const formDetector = new LoginFormDetector(document, focusedElement);
      const result = formDetector.getForm();

      /*
       * The form should NOT be detected as TOTP because it's an email code verification form
       * Even though it says "Verification Required", the text "code we've emailed to" and
       * "Resend code" link indicate it's email verification, not authenticator TOTP
       */
      expect(result?.totpField).toBeNull();
    });
  });
});
