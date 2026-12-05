import { describe } from 'vitest';

import { DetectedFieldType } from '@/utils/formDetector/FormFields';

import { FormField, testDetectedFieldType, testField } from './TestUtils';

describe('CardFormDetector Dutch tests', () => {
  describe('Dutch card form 1 detection', () => {
    const htmlFile = 'nl-card-form1.html';

    testField(FormField.Cardholder, 'kaarthouder', htmlFile);
    testField(FormField.Number, 'kaartnummer', htmlFile);
    testField(FormField.Expiry, 'vervaldatum', htmlFile);
    testField(FormField.Cvv, 'beveiligingscode', htmlFile);
    testDetectedFieldType('kaartnummer', htmlFile, DetectedFieldType.Card);
  });
});
