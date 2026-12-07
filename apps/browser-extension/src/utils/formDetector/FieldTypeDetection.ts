import { CardFormDetector } from '@/utils/formDetector/card/CardFormDetector';
import type { FormDetector } from '@/utils/formDetector/FormDetector';
import type { DetectedFieldType, FormFields } from '@/utils/formDetector/FormFields';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { TotpFormDetector } from '@/utils/formDetector/totp/TotpFormDetector';

/**
 * The detector of each form type, in the priority order which should claim a field first.
 */
const FORM_DETECTORS: (new (document: Document, clickedElement?: HTMLElement) => FormDetector<FormFields>)[] = [
  CardFormDetector,
  IdentityFormDetector,
  LoginFormDetector,
  TotpFormDetector,
];

/**
 * The autofill field type of a field, or null when no form type fills it.
 */
export function detectFieldType(document: Document, field: HTMLElement): DetectedFieldType | null {
  for (const Detector of FORM_DETECTORS) {
    const fieldType = new Detector(document, field).getDetectedFieldType();
    if (fieldType) {
      return fieldType;
    }
  }
  return null;
}
