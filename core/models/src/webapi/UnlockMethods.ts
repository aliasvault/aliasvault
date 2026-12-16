import type { UnlockKeyDerivationParams } from '../metadata/UnlockKeyDerivationParams';

/**
 * One unlock method of the account, with the Account Key encrypted for it.
 */
export type UnlockMethod = {
  /**
   * Null for the master password of a legacy account without an Account Key.
   */
  id: string | null;
  /**
   * The UnlockMethodType token, e.g. 'password' or 'passkey'.
   */
  type: string;
  /**
   * A passkey's name, encrypted with the Account Key and bound to its credential id; null for other methods.
   */
  encryptedName: string | null;
  encryptedAccountKey: string | null;
  encryptedAccountKeyAlgorithm: string | null;
  accountKeyVersion: number;
  /**
   * What the master password's unlock key is derived with; null for other methods.
   */
  unlockKeyDerivationParams: UnlockKeyDerivationParams | null;
  /**
   * A passkey's WebAuthn credential id (base64url); null for other methods.
   */
  credentialId: string | null;
  /**
   * The WebAuthn relying party id a passkey is bound to; null for other methods.
   */
  relyingPartyId: string | null;
  createdAt: string | null;
}

/**
 * Response of GET /v2/UnlockMethod: every unlock method of the account. The
 * Rust sync engine caches it as-is (state `unlockMethods`) to allow for offline unlock.
 */
export type UnlockMethodsResponse = {
  /**
   * The revision of `methods`, as /v2/Status reports it; null for a cache the device changed itself.
   */
  revision: string | null;
  passkeysAvailable: boolean;
  /**
   * The master password first, then the other methods.
   */
  methods: UnlockMethod[];
}
