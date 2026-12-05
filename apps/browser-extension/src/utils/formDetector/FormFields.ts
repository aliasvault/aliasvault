/**
 * Detected field type for autofill trigger fields.
 * Used to determine which popup to show and how to handle the field.
 */
export enum DetectedFieldType {
  Username = 'username',
  Password = 'password',
  Email = 'email',
  Totp = 'totp',
  Card = 'card'
}

/**
 * The fields every form type has; each form type extends it with its own fields (LoginFormFields, CardFormFields).
 */
export type FormFields = {
  form: HTMLFormElement | null;
};
