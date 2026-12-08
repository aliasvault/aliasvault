import { devLog } from '@/utils/devLogger/DevLogger';
import { CardFormDetector } from '@/utils/formDetector/card/CardFormDetector';
import { describeElement } from '@/utils/formDetector/FieldDescription';
import type { FormDetector } from '@/utils/formDetector/FormDetector';
import { DetectedFieldType, type FormFields } from '@/utils/formDetector/FormFields';
import { IdentityFormDetector } from '@/utils/formDetector/identity/IdentityFormDetector';
import { LoginFormDetector } from '@/utils/formDetector/login/LoginFormDetector';
import { TotpFormDetector } from '@/utils/formDetector/totp/TotpFormDetector';

/**
 * The detector of each form type, in the priority order which should claim a field first.
 */
const FORM_DETECTORS: [DetectedFieldType, new (document: Document, clickedElement?: HTMLElement) => FormDetector<FormFields>][] = [
  [DetectedFieldType.Card, CardFormDetector],
  [DetectedFieldType.Identity, IdentityFormDetector],
  [DetectedFieldType.Login, LoginFormDetector],
  [DetectedFieldType.Totp, TotpFormDetector],
];

/**
 * The autofill field types of a field, or an empty list when no form type fills it. The first form type that claims the field
 * decides; when the field is a person's email or name, every later form type that claims it as such is added too.
 * @param skippedTypes - Form types that are not detected at all, such as the ones turned off in settings.
 */
export function detectFieldTypes(document: Document, field: HTMLElement, skippedTypes: DetectedFieldType[] = []): DetectedFieldType[] {
  const fieldTypes: DetectedFieldType[] = [];
  for (const [fieldType, Detector] of FORM_DETECTORS) {
    if (skippedTypes.includes(fieldType)) {
      continue;
    }
    const detector = new Detector(document, field);
    if (!detector.getDetectedFieldType()) {
      continue;
    }
    // Stored field types already hold every type that shares the field, so its form is not detected again.
    const isShared = detector.hasStoredFieldTypes() || detector.isSharedField();
    devLog('[FieldTypeDetection]', fieldType, 'claims', describeElement(field), isShared ? 'as a shared email or name field' : 'as a field of its own');
    if (fieldTypes.length === 0) {
      fieldTypes.push(fieldType);
      if (!isShared) {
        return fieldTypes;
      }
    } else if (isShared) {
      fieldTypes.push(fieldType);
    }
  }
  return fieldTypes;
}
