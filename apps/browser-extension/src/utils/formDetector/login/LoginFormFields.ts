import type { FormFields } from '@/utils/formDetector/FormFields';

/**
 * The fields of a login or registration form.
 */
export type LoginFormFields = FormFields & {
    emailField: HTMLInputElement | null;
    emailConfirmField: HTMLInputElement | null;
    usernameField: HTMLInputElement | null;
    passwordField: HTMLInputElement | null;
    passwordConfirmField: HTMLInputElement | null;

    // Identity fields
    fullNameField: HTMLInputElement | null;
    firstNameField: HTMLInputElement | null;
    lastNameField: HTMLInputElement | null;

    // Birthdate fields can be either a single field or multiple fields
    birthdateField: {
      single: HTMLInputElement | null;
      format: string; // the parts dd, mm and yyyy in the field's order and separator, such as 'dd.mm.yyyy'
      day: HTMLInputElement | null;
      month: HTMLInputElement | null;
      year: HTMLInputElement | null;
    };

    // Gender field can be either select, radio or text input
    genderField: {
      type: 'select' | 'radio' | 'text';
      field: HTMLInputElement | HTMLSelectElement | null;
      radioButtons?: {
        male: HTMLInputElement | null;
        female: HTMLInputElement | null;
        other: HTMLInputElement | null;
      };
    };
};
