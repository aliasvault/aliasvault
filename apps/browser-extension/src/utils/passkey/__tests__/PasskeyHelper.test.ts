import { PASSKEY_PRF_SALT } from '@aliasvault/client/auth/PasskeyUnlock';
import { bytesToBase64, bytesToBase64Url } from '@aliasvault/client/utilities/Base64';
import { describe, it, expect } from 'vitest';

import { PasskeyHelper } from '../PasskeyHelper';

/** A request as the page script sends it, with the PRF input as a string. */
const withPrfInput = (first: string): unknown => ({ challenge: 'AAAA', extensions: { prf: { eval: { first } } } });

describe('PasskeyHelper.isAliasVaultUnlockRequest', () => {
  it('matches the unlock PRF input as base64 and as base64url', () => {
    expect(PasskeyHelper.isAliasVaultUnlockRequest(withPrfInput(bytesToBase64(PASSKEY_PRF_SALT)))).toBe(true);
    expect(PasskeyHelper.isAliasVaultUnlockRequest(withPrfInput(bytesToBase64Url(PASSKEY_PRF_SALT)))).toBe(true);
  });

  it('does not match other requests', () => {
    expect(PasskeyHelper.isAliasVaultUnlockRequest(withPrfInput(bytesToBase64(new TextEncoder().encode('other site salt'))))).toBe(false);
    expect(PasskeyHelper.isAliasVaultUnlockRequest(withPrfInput('not base64!'))).toBe(false);
    expect(PasskeyHelper.isAliasVaultUnlockRequest({ challenge: 'AAAA', extensions: { prf: {} } })).toBe(false);
    expect(PasskeyHelper.isAliasVaultUnlockRequest({ challenge: 'AAAA' })).toBe(false);
    expect(PasskeyHelper.isAliasVaultUnlockRequest(undefined)).toBe(false);
  });
});
