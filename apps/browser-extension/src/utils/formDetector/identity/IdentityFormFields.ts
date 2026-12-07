import type { FormFields } from '@/utils/formDetector/FormFields';

import type { Gender } from '@aliasvault/models/identity';

/**
 * A gender or title choice ("Dhr." / "Mevr."): a select, a group of radio buttons or a custom dropdown with a listbox, with the
 * option, radio button or listbox option that stands for each gender.
 */
export type GenderChoice = {
  kind: 'select' | 'radio' | 'listbox';
  /** The select, the first radio button or the button that opens the listbox. */
  control: HTMLElement;
  options: Partial<Record<Gender, HTMLElement>>;
};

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

    genderField: GenderChoice | null;
  };
