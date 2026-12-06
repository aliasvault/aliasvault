import { describe, expect, it } from 'vitest';

import { DetectedFieldType } from '@/utils/formDetector/FormFields';
import { TotpFormDetector } from '@/utils/formDetector/totp/TotpFormDetector';

import { createTestDom, FormField, testDetectedFieldType, testField } from './TestUtils';

describe('TotpFormDetector German tests', () => {
  describe('German 2FA form 1 detection', () => {
    const htmlFile = 'de-totp-form1.html';

    testField(FormField.Totp, 'eingabe', htmlFile);
    testDetectedFieldType('eingabe', htmlFile, DetectedFieldType.Totp);
  });

  it('should not detect a German email verification form as 2FA', () => {
    const document = createTestDom('de-email-verification-form1.html').window.document;
    const result = new TotpFormDetector(document, document.getElementById('de-verify-0')!).getForm();
    expect(result.totpField).toBeNull();
  });
});
