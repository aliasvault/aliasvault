/**
 * Response of GET /v2/KeyChain: the account-wide keys encrypted with the Account Key. The Account Key encrypted for each
 * unlock method comes from GET /v2/UnlockMethod.
 */
export type KeyChainResponse = {
  encryptedVek: string | null;
  keyVersion: number;
  accountPublicKey: string | null;
  encryptedAccountPrivateKey: string | null;
  signingPublicKey: string | null;
  encryptedSigningPrivateKey: string | null;
}
