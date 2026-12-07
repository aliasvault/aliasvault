import { FieldKey, ItemTypes } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { addableLoginIdentifier, initialLoginIdentifiers, loginIdentifierField, switchedLoginIdentifierValues } from '../LoginIdentifierFields';

describe('LoginIdentifierFields', () => {
  it('should open a login with one identifier on that field under the switcher, new or existing', () => {
    const emailOnly = initialLoginIdentifiers('', 'jane@example.com');
    expect(emailOnly).toEqual({ primary: 'email', both: false });
    expect(loginIdentifierField(ItemTypes.Login, FieldKey.LoginEmail, emailOnly)).toEqual({ shown: true, switcher: true, removable: false });
    expect(loginIdentifierField(ItemTypes.Login, FieldKey.LoginUsername, emailOnly)).toEqual({ shown: false, switcher: false, removable: false });
    expect(addableLoginIdentifier(ItemTypes.Login, emailOnly)).toBe(FieldKey.LoginUsername);

    expect(initialLoginIdentifiers('', '')).toEqual({ primary: 'username', both: false });
  });

  it('should show both identifiers as plain fields when both have a value, the second one removable', () => {
    const both = initialLoginIdentifiers('jane', 'jane@example.com');
    expect(loginIdentifierField(ItemTypes.Login, FieldKey.LoginUsername, both)).toEqual({ shown: true, switcher: false, removable: false });
    expect(loginIdentifierField(ItemTypes.Login, FieldKey.LoginEmail, both)).toEqual({ shown: true, switcher: false, removable: true });
    expect(addableLoginIdentifier(ItemTypes.Login, both)).toBeNull();
  });

  it('should move the shown value to the picked field, and start an alias empty', () => {
    const username = initialLoginIdentifiers('jane@example.com', '');
    expect(switchedLoginIdentifierValues(username, 'email', 'jane@example.com', '')).toEqual({ username: '', email: 'jane@example.com' });
    expect(switchedLoginIdentifierValues(username, 'alias', 'jane@example.com', '')).toEqual({ username: '', email: '' });

    const email = initialLoginIdentifiers('', 'jane@example.com');
    expect(switchedLoginIdentifierValues(email, 'username', '', 'jane@example.com')).toEqual({ username: 'jane@example.com', email: '' });
  });

  it('should leave other item types to the form', () => {
    expect(loginIdentifierField(ItemTypes.Alias, FieldKey.LoginUsername, initialLoginIdentifiers('', ''))).toBeNull();
    expect(addableLoginIdentifier(ItemTypes.Alias, initialLoginIdentifiers('', ''))).toBeNull();
  });
});
