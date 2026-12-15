/**
 * LEGACY: GET /v2/VaultKey/{type} of a server before 0.33.0: the key chain with the master password's encrypted Account
 * Key and derivation parameters. TODO: remove once the minimum server is 0.33.0+.
 */
export type VaultKeyResponse = {
  type: string;
  encryptedAccountKey: string;
  algorithm: string;
  encryptedAccountPrivateKey: string | null;
  accountPublicKey: string | null;
  signingPublicKey: string | null;
  encryptedSigningPrivateKey: string | null;
  encryptedVek: string | null;
  salt: string;
  encryptionType: string;
  encryptionSettings: string;
  keyVersion?: number;
}

/**
 * LEGACY: GET /v2/VaultKey/{type} of a server before 0.33.0. TODO: remove once the minimum server is 0.33.0+.
 */
export type VaultKeyGetResponse = {
  vaultKey: VaultKeyResponse | null;
}
