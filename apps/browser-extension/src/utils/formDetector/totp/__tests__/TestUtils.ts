import { join } from 'path';

import { createFormTestUtils } from '@/utils/formDetector/__tests__/TestUtils';
import { TotpFormDetector } from '@/utils/formDetector/totp/TotpFormDetector';
import { type TotpFormFields } from '@/utils/formDetector/totp/TotpFormFields';

export enum FormField {
  Totp = 'totp'
}

export const { createTestDom, setupFormTest, testField, testDetectedFieldType } = createFormTestUtils<TotpFormFields, FormField>({
  testFormsDir: join(__dirname, 'test-forms'),
  /**
   * Create the TOTP form detector for a focused element.
   */
  createDetector: (document, focusedElement) => new TotpFormDetector(document, focusedElement),
});
