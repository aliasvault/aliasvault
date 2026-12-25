import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { LoginFormDetector } from '../LoginFormDetector';
import { type LoginFormFields } from '../LoginFormFields';
import { LoginFormFiller } from '../LoginFormFiller';

import { setupTestDOM, createMockFormFields, createMockCredential, wasTriggerCalledFor, createDateSelects, createTestDom } from './TestUtils';

import type { Credential } from '@aliasvault/models/vault';

const { window } = new JSDOM('<!DOCTYPE html>');
global.HTMLSelectElement = window.HTMLSelectElement;
global.HTMLInputElement = window.HTMLInputElement;

describe('LoginFormFiller English', () => {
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

  describe('fillBirthdateFields with English month names', () => {
    it('should fill separate fields with English month names', async () => {
      const { daySelect, monthSelect, yearSelect } = createDateSelects(document);

      // Add month options with English month names
      const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];
      months.forEach((month, _) => {
        const option = document.createElement('option');
        option.value = month;
        option.text = month;
        monthSelect.appendChild(option);
      });

      formFields.birthdateField = {
        single: null,
        format: 'dd/mm/yyyy',
        day: daySelect as unknown as HTMLInputElement,
        month: monthSelect as unknown as HTMLInputElement,
        year: yearSelect as unknown as HTMLInputElement
      };

      await formFiller.fillFields(mockCredential);

      expect(daySelect.value).toBe('03');
      expect(monthSelect.value).toBe('February');
      expect(yearSelect.value).toBe('1991');
      expect(wasTriggerCalledFor(mockTriggerInputEvents, daySelect)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, monthSelect)).toBe(true);
      expect(wasTriggerCalledFor(mockTriggerInputEvents, yearSelect)).toBe(true);
    });
  });

  describe('French login form 1 (France Tax Authority)', () => {
    it('should detect and fill username field with autocomplete="username" and name="spi_tmp"', async () => {
      const dom = createTestDom('fr-login-form1.html');
      const doc = dom.window.document;

      // Get the input field
      const usernameInput = doc.getElementById('spi_tmp') as HTMLInputElement;
      expect(usernameInput).not.toBeNull();

      // Create form detector to find the form fields
      const formDetector = new LoginFormDetector(doc, usernameInput);
      const detectedFields = formDetector.getForm();

      // The username field should be detected due to autocomplete="username"
      expect(detectedFields?.usernameField).toBe(usernameInput);

      // If the field is detected, test filling it
      if (detectedFields) {
        const triggerMock = vi.fn();
        const filler = new LoginFormFiller(detectedFields, triggerMock);
        await filler.fillFields(mockCredential);

        expect(usernameInput.value).toBe('testuser');
        expect(wasTriggerCalledFor(triggerMock, usernameInput)).toBe(true);
      }
    });
  });

  describe('English login form 9 (type="email" field with an "Email / Username" label)', () => {
    it('should fill the username of a credential without an email into the account field', async () => {
      const dom = createTestDom('en-login-form9.html');
      const doc = dom.window.document;

      const accountInput = doc.getElementById('login-account-name') as HTMLInputElement;
      const passwordInput = doc.getElementById('login-account-password') as HTMLInputElement;

      const detectedFields = new LoginFormDetector(doc, accountInput).getForm();
      expect(detectedFields).not.toBeNull();

      const credential: Credential = { ...mockCredential, Alias: { ...mockCredential.Alias, Email: undefined } };
      const filler = new LoginFormFiller(detectedFields!, vi.fn());
      await filler.fillFields(credential);

      expect(accountInput.value).toBe('testuser');
      expect(passwordInput.value).toBe('testpass');
    });
  });

  describe('English registration form 10 (readonly email from a previous step, hidden decoy username)', () => {
    it.each(['_uid-2-1000000000', '_uid-3-1000000000', '_uid-4-1000000000'])('should keep the readonly email, leave the decoy empty and fill the rest from #%s', async (clickedId) => {
      const doc = createTestDom('en-registration-form10.html').window.document;
      const detectedFields = new LoginFormDetector(doc, doc.getElementById(clickedId) as HTMLElement).getForm();
      expect(detectedFields).not.toBeNull();

      const triggerMock = vi.fn();
      await new LoginFormFiller(detectedFields!, triggerMock).fillFields(mockCredential);

      const [decoyInput, usernameInput, emailInput, passwordInput] = [1, 2, 3, 4].map(id => doc.getElementById(`_uid-${id}-1000000000`) as HTMLInputElement);
      expect(decoyInput.value).toBe('');
      expect(usernameInput.value).toBe('testuser');
      expect(emailInput.value).toBe('entered-before@example.com');
      expect(wasTriggerCalledFor(triggerMock, emailInput)).toBe(false);
      expect(passwordInput.value).toBe('testpass');
    });
  });
});
