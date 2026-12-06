/**
 * The form type that claims an autofill trigger field; decides which popup the field opens.
 */
export enum DetectedFieldType {
  Login = 'login',
  Totp = 'totp',
  Card = 'card'
}

/**
 * The fields every form type has; each form type extends it with its own fields (LoginFormFields, CardFormFields).
 */
export type FormFields = {
  form: HTMLFormElement | null;
};
