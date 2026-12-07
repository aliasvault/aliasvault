import { FieldKey, ItemTypes } from '@aliasvault/models/vault';

import type { ItemType } from '@aliasvault/models/vault';

/*
 * A login is usually known by a username or by an email. A login with one of the two, new or existing, shows it under a
 * "Username / Email / Alias" switcher (Email and Alias are the two modes of the email field). The "+" menu in the section header
 * adds the missing one, after which both show as plain fields.
 */

/**
 * The login field the switcher shows: the username or the email.
 */
export type LoginIdentifier = 'username' | 'email';

/**
 * A pick of the switcher.
 */
export type LoginIdentifierMode = 'username' | 'email' | 'alias';

/**
 * The identifier fields of a login form: the one that shows under the switcher, and whether both show instead.
 */
export type LoginIdentifierState = {
  primary: LoginIdentifier;
  both: boolean;
};

/** The state of a new login: the username under the switcher. */
export const DEFAULT_LOGIN_IDENTIFIERS: LoginIdentifierState = { primary: 'username', both: false };

/**
 * The field key of an identifier.
 */
function fieldKeyOf(identifier: LoginIdentifier): string {
  return identifier === 'username' ? FieldKey.LoginUsername : FieldKey.LoginEmail;
}

/**
 * Whether a field is the username or email of an item type that uses these rules.
 */
export function isLoginIdentifierField(itemType: ItemType, fieldKey: string): boolean {
  return itemType === ItemTypes.Login && (fieldKey === FieldKey.LoginUsername || fieldKey === FieldKey.LoginEmail);
}

/**
 * The state a login form opens with: both fields when both have a value, the email when only it has one, else the username.
 */
export function initialLoginIdentifiers(username: string, email: string): LoginIdentifierState {
  const hasUsername = username.trim() !== '';
  const hasEmail = email.trim() !== '';
  return { primary: hasEmail && !hasUsername ? 'email' : 'username', both: hasUsername && hasEmail };
}

/**
 * How a login's username or email field shows: on the form, with the switcher as its label, and with a remove button.
 */
export type LoginIdentifierFieldView = { shown: boolean; switcher: boolean; removable: boolean };

/**
 * How a login's username or email field shows: the one under the switcher, or both as plain fields with the second one
 * removable. Null for other fields and item types, which the form decides itself.
 */
export function loginIdentifierField(itemType: ItemType, fieldKey: string, state: LoginIdentifierState): LoginIdentifierFieldView | null {
  if (!isLoginIdentifierField(itemType, fieldKey)) {
    return null;
  }
  const isPrimary = fieldKeyOf(state.primary) === fieldKey;
  return { shown: state.both || isPrimary, switcher: !state.both && isPrimary, removable: state.both && !isPrimary };
}

/**
 * The identifier field the section's "+" menu adds next to the shown one, or null when both show.
 */
export function addableLoginIdentifier(itemType: ItemType, state: LoginIdentifierState): string | null {
  return itemType === ItemTypes.Login && !state.both ? fieldKeyOf(state.primary === 'username' ? 'email' : 'username') : null;
}

/**
 * The username and email after a switcher pick of `mode`: the value that shows moves to the picked field, so a pick drops
 * nothing the user typed or saved. Alias starts empty, as the form then generates an address.
 */
export function switchedLoginIdentifierValues(
  state: LoginIdentifierState,
  mode: LoginIdentifierMode,
  username: string,
  email: string,
): { username: string; email: string } {
  const shown = state.primary === 'username' ? username : email;
  if (mode === 'alias') {
    return { username: '', email: '' };
  }
  return mode === 'username' ? { username: shown, email: '' } : { username: '', email: shown };
}

/**
 * The field a switcher pick shows.
 */
export function identifierOfMode(mode: LoginIdentifierMode): LoginIdentifier {
  return mode === 'username' ? 'username' : 'email';
}
