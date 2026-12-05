import { readFileSync } from 'fs';
import { join } from 'path';

import { JSDOM, type DOMWindow } from 'jsdom';
import { it, expect, vi } from 'vitest';

import type { FormDetector } from '@/utils/formDetector/FormDetector';
import type { DetectedFieldType, FormFields } from '@/utils/formDetector/FormFields';
import { getDeepElementById } from '@/utils/ShadowDom';

/**
 * The test helpers of one form type, created by {@link createFormTestUtils}.
 */
export type FormTestUtils<TFields extends FormFields, TFieldName extends string> = {
  /** Create a JSDOM instance for a test HTML file that can be used as input to the form detector. */
  createTestDom: (htmlFile: string) => JSDOM;
  /** Detect the form around the element with the given id in a test HTML file. */
  setupFormTest: (htmlFile: string, focusedElementId: string) => { document: Document; result: TFields | null };
  /** Test that the element with the given id is detected as the named field. */
  testField: (fieldName: TFieldName, elementId: string, htmlFile: string) => void;
  /** Test the field type detected when the element with the given id is focused. */
  testDetectedFieldType: (elementId: string, htmlFile: string, expected: DetectedFieldType | null) => void;
};

/**
 * Create the test helpers for one form type, so every form type is tested the same way: a test HTML file per real-world form
 * in its own `__tests__/test-forms` folder, and one `testField()` call per field.
 * @param options.testFormsDir - The folder that holds the test HTML files.
 * @param options.createDetector - Creates the form type's detector for a focused element.
 * @param options.nestedFields - The property path of a field that is not the form's `<fieldName>Field` property, such as one part of a date.
 */
export function createFormTestUtils<TFields extends FormFields, TFieldName extends string>(options: {
  testFormsDir: string;
  createDetector: (document: Document, focusedElement: HTMLElement) => FormDetector<TFields>;
  nestedFields?: Partial<Record<TFieldName, string[]>>;
}): FormTestUtils<TFields, TFieldName> {
  /**
   * Create a JSDOM instance for a test HTML file.
   */
  const createTestDom = (htmlFile: string): JSDOM => new JSDOM(readFileSync(join(options.testFormsDir, htmlFile), 'utf-8'), {
    url: 'http://localhost',
    runScripts: 'dangerously',
    resources: 'usable'
  });

  /**
   * Find an element by id in a test document; it may live inside a component's shadow root.
   */
  const getTestElement = (document: Document, elementId: string, htmlFile: string): HTMLElement => {
    const element = getDeepElementById(document, elementId);
    if (!element) {
      throw new Error(`Test setup failed: Element with id "${elementId}" not found in test HTML. Check if the element is present in the test HTML file: ${htmlFile}`);
    }
    return element;
  };

  /**
   * Set up a form detection test.
   */
  const setupFormTest = (htmlFile: string, focusedElementId: string): { document: Document; result: TFields | null } => {
    const document = createTestDom(htmlFile).window.document;
    const focusedElement = getTestElement(document, focusedElementId, htmlFile);
    return { document, result: options.createDetector(document, focusedElement).getForm() };
  };

  /**
   * Helper function to test field detection.
   */
  const testField = (fieldName: TFieldName, elementId: string, htmlFile: string): void => {
    it(`should detect ${fieldName} field`, () => {
      const { document, result } = setupFormTest(htmlFile, elementId);
      const expectedElement = getTestElement(document, elementId, htmlFile);

      const path = options.nestedFields?.[fieldName] ?? [`${fieldName}Field`];
      const field = path.reduce<unknown>((value, key) => (value as Record<string, unknown> | null | undefined)?.[key], result);
      expect(field).toBe(expectedElement);
    });
  };

  /**
   * Helper function to test the detected field type of a focused element.
   */
  const testDetectedFieldType = (elementId: string, htmlFile: string, expected: DetectedFieldType | null): void => {
    it(`should detect field type ${expected ?? 'none'} for #${elementId}`, () => {
      const document = createTestDom(htmlFile).window.document;
      const focusedElement = getTestElement(document, elementId, htmlFile);
      expect(options.createDetector(document, focusedElement).getDetectedFieldType()).toBe(expected);
    });
  };

  return { createTestDom, setupFormTest, testField, testDetectedFieldType };
}

/**
 * Setup a test DOM to be used in unit test context.
 */
export const setupTestDOM = () : { window: DOMWindow, document: Document } => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
    url: 'http://localhost',
    storageQuota: 10000000
  });
  const window = dom.window;
  const document = window.document;

  // Mock localStorage
  const localStorageMock = {
    getItem: vi.fn(),
    setItem: vi.fn(),
    clear: vi.fn(),
    removeItem: vi.fn(),
    length: 0,
    key: vi.fn(),
  };
  Object.defineProperty(window, 'localStorage', { value: localStorageMock });

  return { window, document };
};

/**
 * Check if the trigger input event was called for a specific field.
 */
export const wasTriggerCalledFor = (mockTriggerInputEvents: ReturnType<typeof vi.fn>, field: HTMLElement | null): boolean => {
  if (!field) {
    return false;
  }
  return mockTriggerInputEvents.mock.calls.some(call => call[0] === field);
};
