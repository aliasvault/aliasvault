import { CardFormDetector } from '@/utils/formDetector/card/CardFormDetector';
import type { FormDetector } from '@/utils/formDetector/FormDetector';
import type { DetectedFieldType, FormFields } from '@/utils/formDetector/FormFields';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { TotpFormDetector } from '@/utils/formDetector/totp/TotpFormDetector';

/**
 * The detector of each form type, in the order they claim a field. Login comes before TOTP, so a code field without a 2FA
 * signal of its own that also looks like a username stays a username.
 */
const FORM_DETECTORS: (new (document: Document, clickedElement?: HTMLElement) => FormDetector<FormFields>)[] = [
  CardFormDetector,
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
