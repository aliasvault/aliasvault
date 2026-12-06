import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { type LoginFormFields } from '../LoginFormFields';
import { LoginFormFiller } from '../LoginFormFiller';

import { setupTestDOM, createMockFormFields, createMockCredential, createDateSelects } from './TestUtils';

import type { Credential } from '@aliasvault/models/vault';

const { window } = new JSDOM('<!DOCTYPE html>');
global.HTMLSelectElement = window.HTMLSelectElement;
global.HTMLInputElement = window.HTMLInputElement;

describe('LoginFormFiller German', () => {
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

  it('should fill separate fields with German month names', async () => {
    const { daySelect, monthSelect, yearSelect } = createDateSelects(document);
    const months = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    months.forEach(month => {
      const option = document.createElement('option');
      option.value = month;
      option.text = month;
      monthSelect.appendChild(option);
    });

    formFields.birthdateField = {
      single: null,
      format: 'yyyy-mm-dd',
      day: daySelect as unknown as HTMLInputElement,
      month: monthSelect as unknown as HTMLInputElement,
      year: yearSelect as unknown as HTMLInputElement
    };

    await formFiller.fillFields(mockCredential);

    expect(daySelect.value).toBe('03');
    expect(monthSelect.value).toBe('Februar');
    expect(yearSelect.value).toBe('1991');
  });

  it('should fill a single birthdate field in the German date format', async () => {
    const birthdateInput = document.createElement('input');
    formFields.birthdateField = { single: birthdateInput, format: 'dd.mm.yyyy', day: null, month: null, year: null };

    await formFiller.fillFields(mockCredential);

    expect(birthdateInput.value).toBe('03.02.1991');
  });
});
