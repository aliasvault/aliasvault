import type { FormFields } from '@/utils/formDetector/FormFields';
import type { BirthdateFields } from '@/utils/formDetector/shared/BirthdateFields';
import type { GenderChoice } from '@/utils/formDetector/shared/GenderFields';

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

    birthdateField: BirthdateFields;

    genderField: GenderChoice | null;
};
