/**
 * The form type that claims an autofill trigger field; decides which popup the field opens.
 */
export enum DetectedFieldType {
  Login = 'login',
  Totp = 'totp',
  Card = 'card',
  Identity = 'identity'
}

/**
 * The fields every form type has; each form type extends it with its own fields.
 */
export type FormFields = {
  form: HTMLFormElement | null;
};
