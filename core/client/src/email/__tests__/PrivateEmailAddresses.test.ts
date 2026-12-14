import { describe, expect, it } from 'vitest';

import { hasPrivateEmailAddress } from '../PrivateEmailAddresses';

describe('hasPrivateEmailAddress', () => {
  it('is true when an address is on a private domain, ignoring case', () => {
    expect(hasPrivateEmailAddress(['jane@gmail.com', 'Jane.Doe@AliasVault.net'], ['aliasvault.net'])).toBe(true);
  });

  it('is false without addresses on a private domain', () => {
    expect(hasPrivateEmailAddress(['jane@gmail.com'], ['aliasvault.net'])).toBe(false);
    expect(hasPrivateEmailAddress([], ['aliasvault.net'])).toBe(false);
    expect(hasPrivateEmailAddress(['jane@aliasvault.net'], [])).toBe(false);
  });

  it('matches the whole domain, not a domain that ends with it', () => {
    expect(hasPrivateEmailAddress(['jane@notaliasvault.net'], ['aliasvault.net'])).toBe(false);
    expect(hasPrivateEmailAddress(['jane@mail.aliasvault.net'], ['aliasvault.net'])).toBe(false);
  });

  it('skips blank domains', () => {
    expect(hasPrivateEmailAddress(['jane@'], ['', ' '])).toBe(false);
  });
});
