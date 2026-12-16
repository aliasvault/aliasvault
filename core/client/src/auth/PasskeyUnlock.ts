import { bytesToBase64, bytesToBase64Url } from '../utilities/Base64';

import { UnlockMethodCache } from './UnlockMethodCache';
import { VaultKeyService } from './VaultKeyService';
import { assertionToJson, getAssertion, prfExtension, prfResult, WebAuthnNotSupportedError } from './WebAuthn';

import type { SrpLoginService } from './SrpLoginService';
import type { PasskeyLoginResponse, UnlockMethod } from '@aliasvault/models/webapi';

/**
 * A finished passkey login: the server's answer plus the passkey's unlock key (its PRF output) and credential id (base64url).
 */
export type PasskeyLoginResult = PasskeyLoginResponse & { unlockKey: string; credentialId: string };

/**
 * The PRF input every passkey is evaluated with. Changing it breaks every enrolled passkey.
 */
export const PASSKEY_PRF_SALT = new Uint8Array(new TextEncoder().encode('AliasVault passkey unlock v1'));

/**
 * A random challenge for an assertion only this client checks: the PRF output is what matters, not the signature.
 */
const localChallenge = (): string => bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));

/**
 * Ask a passkey for its PRF output, which is its unlock key.
 * @param rpId - the relying party id the passkeys are bound to
 * @param credentialIds - the passkeys the browser may offer (base64url)
 * @throws {WebAuthnNotSupportedError} when the authenticator returns no PRF output.
 */
export async function derivePasskeyPrfOutput(rpId: string, credentialIds: string[]): Promise<{ credentialId: string; output: Uint8Array }> {
  const assertion = await getAssertion({ challenge: localChallenge(), rpId, allowCredentials: credentialIds.map(id => ({ id, type: 'public-key' })) }, prfExtension(PASSKEY_PRF_SALT));
  const { output } = prfResult(assertion);
  if (!output) {
    throw new WebAuthnNotSupportedError();
  }
  return { credentialId: bytesToBase64Url(new Uint8Array(assertion.rawId)), output };
}

/**
 * Log in with a passkey: the server checks its signature and returns the session tokens; the passkey's PRF output is its
 * unlock key. The user picks the passkey in the browser prompt; no username is sent.
 * @param loginService - the login requests
 * @param rememberMe - whether to request an extended token lifetime
 * @param signal - cancels the login, closing the browser prompt when it is open
 * @throws {WebAuthnNotSupportedError} when the authenticator returns no PRF output.
 */
export async function loginWithPasskey(loginService: SrpLoginService, rememberMe: boolean, signal?: AbortSignal): Promise<PasskeyLoginResult> {
  const { options, loginSessionId } = await loginService.initiatePasskeyLogin();
  signal?.throwIfAborted();
  const assertion = await getAssertion(options, prfExtension(PASSKEY_PRF_SALT), signal);
  const { output } = prfResult(assertion);
  if (!output) {
    throw new WebAuthnNotSupportedError();
  }

  signal?.throwIfAborted();
  const response = await loginService.validatePasskeyLogin({ loginSessionId, credential: assertionToJson(assertion), rememberMe });
  return { ...response, unlockKey: bytesToBase64(output), credentialId: bytesToBase64Url(new Uint8Array(assertion.rawId)) };
}

/**
 * The cached passkeys an unlock prompt offers. A prompt takes the relying party id of the latest registered passkey which gives us the most up-to-date one.
 */
async function unlockPasskeys(): Promise<UnlockMethod[]> {
  const passkeys = (await UnlockMethodCache.cachedPasskeys()).filter(passkey => passkey.credentialId && passkey.relyingPartyId);
  const rpId = passkeys.at(-1)?.relyingPartyId;
  return passkeys.filter(passkey => passkey.relyingPartyId === rpId);
}

/**
 * Whether this device has a cached passkey unlock method.
 */
export async function hasPasskeyUnlock(): Promise<boolean> {
  return (await unlockPasskeys()).length > 0;
}

/**
 * Unlock with a cached passkey: its PRF output opens the cached key chain with the Account Key encrypted for that
 * passkey. Runs without the server; the caller stores the returned Account Key in the session.
 * @returns The Account Key.
 * @throws Error with AppErrorCode.UNLOCK_KEY_REJECTED (E-206) when the passkey's key does not open the chain.
 */
export async function unlockWithPasskey(): Promise<string> {
  const passkeys = await unlockPasskeys();
  if (!passkeys.length) {
    throw new Error('No passkey unlock method is set up.');
  }

  const { credentialId, output } = await derivePasskeyPrfOutput(passkeys[0].relyingPartyId!, passkeys.map(passkey => passkey.credentialId!));
  const method = passkeys.find(passkey => passkey.credentialId === credentialId);
  if (!method) {
    throw new Error('The passkey is not an unlock method of this account.');
  }
  return VaultKeyService.verifyUnlockKey(bytesToBase64(output), method.encryptedAccountKey);
}
