import { devLog } from '@/utils/devLogger/DevLogger';
import { CardFormDetector, getCardFields } from '@/utils/formDetector/card/CardFormDetector';
import { describeElement } from '@/utils/formDetector/FieldDescription';
import { CombinedFieldExclusionPatterns, type FieldPatternEntry } from '@/utils/formDetector/FieldPatterns';
import { FormDetector } from '@/utils/formDetector/FormDetector';
import { DetectedFieldType } from '@/utils/formDetector/FormFields';

import { CombinedIdentityFieldExclusionPatterns, CombinedIdentityFieldPatterns } from './IdentityFieldPatterns';
import { type IdentityFormFields } from './IdentityFormFields';

/** The name of a field in {@link IdentityFormFields}. */
type IdentityFieldName = Exclude<keyof IdentityFormFields, 'form'>;

/** Input types a house number or postal code input can have. */
const NUMERIC_INPUT_TYPES = ['text', 'tel', 'number'];

/**
 * Each identity field with its entry and the input types it is searched in, in the order the fields are claimed. A field with
 * more specific words comes before the field whose words it also holds: "street number" before "street", "company name" and
 * every other field before the first name, which matches a bare "name".
 */
const IDENTITY_FIELD_SEARCHES: [IdentityFieldName, FieldPatternEntry, string[]][] = [
  ['emailField', CombinedIdentityFieldPatterns.email, ['text', 'email']],
  ['middleNameField', CombinedIdentityFieldPatterns.middleName, ['text']],
  ['lastNameField', CombinedIdentityFieldPatterns.lastName, ['text']],
  ['fullNameField', CombinedIdentityFieldPatterns.fullName, ['text']],
  ['companyField', CombinedIdentityFieldPatterns.company, ['text']],
  ['houseNumberAdditionField', CombinedIdentityFieldPatterns.houseNumberAddition, ['text']],
  ['houseNumberField', CombinedIdentityFieldPatterns.houseNumber, NUMERIC_INPUT_TYPES],
  ['addressLine2Field', CombinedIdentityFieldPatterns.addressLine2, ['text']],
  ['addressLine1Field', CombinedIdentityFieldPatterns.addressLine1, ['text']],
  ['postalCodeField', CombinedIdentityFieldPatterns.postalCode, NUMERIC_INPUT_TYPES],
  ['cityField', CombinedIdentityFieldPatterns.city, ['text']],
  ['countryField', CombinedIdentityFieldPatterns.country, ['text', 'select']],
  ['stateField', CombinedIdentityFieldPatterns.state, ['text', 'select']],
  ['phoneField', CombinedIdentityFieldPatterns.phone, NUMERIC_INPUT_TYPES],
  ['firstNameField', CombinedIdentityFieldPatterns.firstName, ['text']],
];

/** The fields a user starts an address form with. Only these open the popup on focus; the other fields show just the icon. */
const IDENTITY_TRIGGER_FIELDS: IdentityFieldName[] = ['emailField', 'fullNameField', 'firstNameField', 'lastNameField', 'addressLine1Field'];

/**
 * The identity fields found in a form.
 */
export function getIdentityFields(form: IdentityFormFields | null): HTMLInputElement[] {
  if (!form) {
    return [];
  }
  return IDENTITY_FIELD_SEARCHES.map(([name]) => form[name]).filter((field): field is HTMLInputElement => field !== null);
}

/**
 * Detects name and address forms, such as the shipping address of a checkout.
 */
export class IdentityFormDetector extends FormDetector<IdentityFormFields> {
  protected readonly fieldType = DetectedFieldType.Identity;

  protected readonly explicitAutocompleteTokens = IDENTITY_FIELD_SEARCHES.flatMap(([, entry]) => entry.autocomplete ?? []);

  protected override readonly exclusionPatterns = [...CombinedFieldExclusionPatterns, ...CombinedIdentityFieldExclusionPatterns];

  /** The email and name fields, which an alias fills too. */
  protected override readonly sharedFields: IdentityFieldName[] = ['emailField', 'fullNameField', 'firstNameField', 'middleNameField', 'lastNameField'];

  /**
   * Whether the form asks for an address: its street, postal code or city field is named by an autocomplete token, or it has a
   * postal code field next to a street or city field. A form with only name fields is a registration form, which an alias fills.
   */
  public containsIdentityForm(): boolean {
    const { addressLine1Field, postalCodeField, cityField } = this.getForm();
    if ([addressLine1Field, postalCodeField, cityField].some(field => field !== null && this.hasExplicitAutocomplete(field))) {
      return true;
    }
    return postalCodeField !== null && (addressLine1Field !== null || cityField !== null);
  }

  /**
   * The identity fields of the form around the clicked element, or of the whole document without one.
   */
  public getForm(): IdentityFormFields {
    return this.detectForm();
  }

  /**
   * Whether the clicked field is one of {@link IDENTITY_TRIGGER_FIELDS}.
   */
  public isTriggerField(): boolean {
    const clickedField = this.getClickedField();
    return IDENTITY_TRIGGER_FIELDS.some(name => name === clickedField);
  }

  /**
   * Whether the clicked element is a name, email, address or phone field of an address form.
   */
  protected claimsClickedField(): boolean {
    if (this.hasTooManyInputs(this.getFormWrapper())) {
      return false;
    }

    // Quick check on the clicked field alone first: most focused fields are no identity field, and the full form scan is far more costly.
    const clickedElements = this.getClickedElements();
    if (!clickedElements.some(element => IDENTITY_FIELD_SEARCHES.some(([, entry, types]) => this.matchesEntry(element, entry, types)))) {
      return false;
    }

    const form = this.getForm();
    const isIdentityField = getIdentityFields(form).some(field => clickedElements.includes(field)) && this.containsIdentityForm();
    devLog('[IdentityFormDetector] getDetectedFieldType:', isIdentityField ? 'identity' : 'null', '-', describeElement(this.clickedElement));
    return isIdentityField;
  }

  /**
   * Create a form entry. Fields are found in the order of {@link IDENTITY_FIELD_SEARCHES} and never reused. The payment card
   * fields of the same form are the card detector's ("name on card" is no name field), and a second email field is no address.
   */
  protected detectFormFields(wrapper: HTMLElement | null): IdentityFormFields {
    const cardDetector = new CardFormDetector(this.document, this.clickedElement ?? undefined);
    const claimed: HTMLInputElement[] = cardDetector.containsCardForm() ? getCardFields(cardDetector.getForm()) : [];

    const fields = {} as Record<IdentityFieldName, HTMLInputElement | null>;
    for (const [name, entry, types] of IDENTITY_FIELD_SEARCHES) {
      fields[name] = this.claimField(wrapper, entry, types, claimed);
      if (name === 'emailField') {
        claimed.push(...this.findAllInputFields(wrapper, entry, types, claimed));
      }
    }

    return { form: wrapper as HTMLFormElement, ...fields };
  }
}
