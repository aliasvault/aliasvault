import type { AccountKeyHierarchy, AvexHeader, FaviconTarget, FilterCredentialsInput, FilterCredentialsOutput, JwkPair, KeyChainOpenResult, MobileLoginApproval, ParsedEmail, PinFailure, ReencryptedAccountKey, RsaKeyPair, SrpEphemeral, SrpSession } from './RustCoreTypes';

/**
 * One running operation of the Rust vault sync engine.
 */
export interface IVaultSyncSession {
  /** The next command for the host, as JSON. */
  nextCommand(): Promise<string>;

  /** Take the raw bytes attached to the last command (the body of a binary `http` request), if any. */
  commandBytes(): Promise<Uint8Array | null>;

  /** Hand the host's response to the last command back, as JSON, with raw bytes for a `dbExport`. */
  resume(responseJson: string, bytes: Uint8Array | null): Promise<void>;

  /** Release the session. */
  free(): void;
}

/**
 * The Rust core as the client core sees it: one function per exported core operation, every call asynchronous so a host may route it over a native bridge.
 */
export interface IRustCore {
  init(): Promise<void>;

  extractDomain(url: string): Promise<string>;
  extractRootDomain(domain: string): Promise<string>;
  isRpIdAllowedForHost(rpId: string, host: string): Promise<boolean>;
  isRelatedOriginAllowed(callerOrigin: string, origins: string[]): Promise<boolean>;
  selectFaviconTarget(urls: string[]): Promise<FaviconTarget | null>;
  filterCredentials(input: FilterCredentialsInput): Promise<FilterCredentialsOutput>;

  generateTotpCode(secret: string, unixSeconds: number, algorithm: string, digits: number, period: number): Promise<string | null>;

  generatePassword(settingsJson: string): Promise<string>;
  getDicewareLanguages(): Promise<string[]>;
  generateIdentity(requestJson: string): Promise<string>;
  generateIdentityUsername(inputJson: string): Promise<string>;
  generateIdentityEmailPrefix(inputJson: string): Promise<string>;
  generateRandomEmailPrefix(length: number): Promise<string>;
  getIdentityLanguages(): Promise<string[]>;
  getIdentityAgeRanges(): Promise<string[]>;

  parseEmailSource(source: Uint8Array): Promise<ParsedEmail>;
  decodeEmailSource(source: Uint8Array): Promise<Uint8Array>;
  extractEmailAttachment(source: Uint8Array, index: number, detachedBody?: Uint8Array): Promise<Uint8Array>;
  rebuildEmailSource(source: Uint8Array, detachedBodies: Uint8Array[]): Promise<Uint8Array>;

  symmetricDecrypt(base64Ciphertext: string, keyBase64: string): Promise<string>;
  symmetricDecryptBytes(encrypted: Uint8Array, keyBase64: string): Promise<Uint8Array>;
  symmetricEncryptBytes(plaintext: Uint8Array, keyBase64: string): Promise<Uint8Array>;
  generateRsaKeyPair(): Promise<RsaKeyPair>;
  rsaDecrypt(base64Ciphertext: string, privateKeyJwk: string): Promise<Uint8Array>;
  decryptManifestInvitationName(encryptedName: string, manifestId: string, privateKeyJwk: string): Promise<string>;
  accountSigningKeyFingerprint(encryptedSigningPrivateKey: string, accountKeyBase64: string): Promise<string>;
  mobileLoginPublicKeyHash(publicKeyJwk: string): Promise<string>;
  mobileLoginVerificationCode(publicKeyJwk: string): Promise<string>;
  mobileLoginOpenApproval(privateKeyJwk: string, encryptedAccountKey: string, encryptedPayloadKey: string, encryptedPayload: string): Promise<MobileLoginApproval>;

  pinGenerateSalt(): Promise<Uint8Array>;
  pinExtensionSalt(salt: Uint8Array, extensionId: string): Promise<Uint8Array>;
  pinEncrypt(pin: string, salt: Uint8Array, secret: Uint8Array): Promise<Uint8Array>;
  pinDecrypt(pin: string, salt: Uint8Array, encrypted: Uint8Array): Promise<Uint8Array>;
  pinIsLocked(failedAttempts: number): Promise<boolean>;
  pinRegisterFailure(failedAttempts: number): Promise<PinFailure>;

  avexEncrypt(avux: Uint8Array, password: string, exportedAt: string, appVersion: string): Promise<Uint8Array>;
  avexParseHeader(avex: Uint8Array): Promise<AvexHeader>;
  avexDecrypt(avex: Uint8Array, password: string): Promise<Uint8Array>;

  argon2DeriveKey(password: string, salt: string, encryptionSettings: string): Promise<Uint8Array>;
  deriveSrpPasswordHash(unlockKeyBase64: string, encryptionType: string): Promise<string>;
  openKeyChainWithUnlockKey(unlockKey: string, encryptedAccountKey: string, encryptedVek: string, encryptedAccountPrivateKey: string | null): Promise<KeyChainOpenResult>;
  openKeyChainWithAccountKey(accountKey: string, encryptedVek: string, encryptedAccountPrivateKey: string | null): Promise<KeyChainOpenResult>;
  createAccountKeyHierarchy(unlockKeyBase64: string): Promise<AccountKeyHierarchy>;
  reencryptAccountKey(encryptedAccountKey: string, oldUnlockKeyBase64: string, newUnlockKeyBase64: string): Promise<ReencryptedAccountKey | null>;
  encryptAccountKeyWithUnlockKey(accountKeyBase64: string, unlockKeyBase64: string): Promise<string>;
  encryptUnlockMethodName(name: string, credentialId: string, accountKeyBase64: string): Promise<string>;
  decryptUnlockMethodName(encryptedName: string, credentialId: string, accountKeyBase64: string): Promise<string>;

  srpGenerateSalt(): Promise<string>;
  srpDerivePrivateKey(salt: string, identity: string, passwordHash: string): Promise<string>;
  srpDeriveVerifier(privateKey: string): Promise<string>;
  srpGenerateEphemeral(): Promise<SrpEphemeral>;
  srpDeriveSession(clientSecret: string, serverPublic: string, salt: string, identity: string, privateKey: string): Promise<SrpSession>;
  srpVerifySession(clientPublic: string, clientProof: string, sessionKey: string, serverProof: string): Promise<boolean>;

  vaultCodecLogoIdFor(manifestId: string, kind: string, source: string): Promise<string>;
  vaultCodecLogoContentHash(bytes: Uint8Array): Promise<string>;

  createVaultSyncSession(requestJson: string): Promise<IVaultSyncSession>;

  /** The key pair the vault stores for a PKCS#8 DER passkey private key (P-256, Ed25519 or RSA). */
  passkeyPkcs8ToJwk(pkcs8Der: Uint8Array): Promise<JwkPair>;

  /** The key pair the vault stores for a raw P-256 private scalar. */
  passkeyP256ScalarToJwk(scalar: Uint8Array): Promise<JwkPair>;

  /** The key pair the vault stores for a raw Ed25519 private key (its 32-byte seed). */
  passkeyEd25519SeedToJwk(seed: Uint8Array): Promise<JwkPair>;
}
