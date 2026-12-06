import { describe } from 'vitest';

import { DetectedFieldType } from '@/utils/formDetector/FormFields';

import { FormField, testDetectedFieldType, testField } from './TestUtils';

describe('CardFormDetector German tests', () => {
  describe('German card form 1 detection', () => {
    const htmlFile = 'de-card-form1.html';

    testField(FormField.Cardholder, 'karteninhaber', htmlFile);
    testField(FormField.Number, 'kartennummer', htmlFile);
    testField(FormField.Expiry, 'ablaufdatum', htmlFile);
    testField(FormField.Cvv, 'pruefnummer', htmlFile);
    testDetectedFieldType('kartennummer', htmlFile, DetectedFieldType.Card);
    testDetectedFieldType('geschenkkarte', htmlFile, null);
  });
});
