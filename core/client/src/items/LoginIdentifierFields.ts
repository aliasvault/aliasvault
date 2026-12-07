import { FieldKey, ItemTypes } from '@aliasvault/models/vault';

import type { ItemType } from '@aliasvault/models/vault';

/*
 * A login is usually known by a username or by an email. A new login shows one of the two under a "Username / Email / Alias"
 * switcher (Email and Alias are the two modes of the email field); an existing login shows the fields it has as plain fields.
 * Either way the "+" menu in the section header adds the missing one, after which both show as plain fields.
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
 * The identifier fields of a login form: the one that shows, whether both show, and whether the form uses the switcher (new items).
 */
export type LoginIdentifierState = {
  primary: LoginIdentifier;
  both: boolean;
  switcher: boolean;
};

/** The state of a new login: the username under the switcher. */
export const DEFAULT_LOGIN_IDENTIFIERS: LoginIdentifierState = { primary: 'username', both: false, switcher: true };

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
 * @param isNew - Whether the item is new, which gives it the switcher.
 */
export function initialLoginIdentifiers(username: string, email: string, isNew: boolean): LoginIdentifierState {
  const hasUsername = username.trim() !== '';
  const hasEmail = email.trim() !== '';
  return { primary: hasEmail && !hasUsername ? 'email' : 'username', both: hasUsername && hasEmail, switcher: isNew };
}

/**
 * Whether a login's username or email field is on the form; null for other fields and item types, which the form decides itself.
 */
export function isLoginIdentifierShown(itemType: ItemType, fieldKey: string, state: LoginIdentifierState): boolean | null {
  return isLoginIdentifierField(itemType, fieldKey) ? state.both || fieldKeyOf(state.primary) === fieldKey : null;
}

/**
 * The identifier field the section's "+" menu adds next to the shown one, or null when both show.
 */
export function addableLoginIdentifier(itemType: ItemType, state: LoginIdentifierState): string | null {
  return itemType === ItemTypes.Login && !state.both ? fieldKeyOf(state.primary === 'username' ? 'email' : 'username') : null;
}

/**
 * Whether the field carries the switcher: the one identifier field of a new login.
 */
export function showsLoginIdentifierSwitcher(itemType: ItemType, fieldKey: string, state: LoginIdentifierState): boolean {
  return isLoginIdentifierField(itemType, fieldKey) && state.switcher && !state.both && fieldKeyOf(state.primary) === fieldKey;
}

/**
 * Whether a login's identifier field can be removed (the second one, next to the other); null for other fields and item types.
 */
export function isLoginIdentifierRemovable(itemType: ItemType, fieldKey: string, state: LoginIdentifierState): boolean | null {
  return isLoginIdentifierField(itemType, fieldKey) ? state.both && fieldKeyOf(state.primary) !== fieldKey : null;
}

/**
 * The field a switcher pick shows.
 */
export function identifierOfMode(mode: LoginIdentifierMode): LoginIdentifier {
  return mode === 'username' ? 'username' : 'email';
}
