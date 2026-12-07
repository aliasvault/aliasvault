import type { FormFields } from '@/utils/formDetector/FormFields';
import type { BirthdateFields } from '@/utils/formDetector/shared/BirthdateFields';
import type { GenderChoice } from '@/utils/formDetector/shared/GenderFields';

/**
 * The fields of a name and address form.
 */
export type IdentityFormFields = FormFields & {
    fullNameField: HTMLInputElement | null;
    firstNameField: HTMLInputElement | null;
    middleNameField: HTMLInputElement | null;
    lastNameField: HTMLInputElement | null;
    companyField: HTMLInputElement | null;
    emailField: HTMLInputElement | null;
    emailConfirmField: HTMLInputElement | null;
    phoneField: HTMLInputElement | null;

    // The street address is one line, or a street with separate house number (and addition) fields
    addressLine1Field: HTMLInputElement | null;
    addressLine2Field: HTMLInputElement | null;
    houseNumberField: HTMLInputElement | null;
    houseNumberAdditionField: HTMLInputElement | null;

    postalCodeField: HTMLInputElement | null;
    cityField: HTMLInputElement | null;
    stateField: HTMLInputElement | null;
    countryField: HTMLInputElement | null;

    birthdateField: BirthdateFields;
    genderField: GenderChoice | null;
  };
