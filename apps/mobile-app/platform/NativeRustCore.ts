import { Buffer } from 'buffer';

import type { IRustCore } from '@aliasvault/client/rust/RustCoreBinding';

import NativeVaultManager from '@/specs/NativeVaultManager';

/**
 * Call one Rust core function through the native dispatcher: positional arguments travel as a JSON array, the result
 * comes back as JSON text.
 */
async function call<T>(name: string, ...args: unknown[]): Promise<T> {
  return JSON.parse(await NativeVaultManager.rustCall(name, JSON.stringify(args))) as T;
}

/**
 * Call a function that returns bytes, which the dispatcher sends as a base64 string.
 */
async function callForBytes(name: string, ...args: unknown[]): Promise<Uint8Array> {
  return new Uint8Array(Buffer.from(await call<string>(name, ...args), 'base64'));
}

/**
 * Encode bytes as the base64 string the dispatcher expects for a byte argument.
 */
function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

/**
 * Reject a core function that mobile JavaScript never calls because the native layer (Swift/Kotlin) runs it.
 */
function notImplementedOnMobile(name: string, reason: string): Promise<never> {
  return Promise.reject(new Error(`${name} is not implemented on mobile: ${reason}`));
}

const PIN_IS_NATIVE = 'PIN unlock runs in the native VaultStore';
const AVEX_IMPORT_IS_WEB = 'the mobile app exports .avex files, only the web app imports them';
const PASSKEY_UNLOCK_IS_WEB = 'only the web app unlocks with a passkey';
const MOBILE_LOGIN_IS_WEB = 'the mobile app approves a mobile login, only the web app and the browser extension request one';

/*
 * The client core's Rust binding on mobile: the uniffi Swift/Kotlin bindings, reached through the one generic
 * `NativeVaultManager.rustCall` method. Swift and Kotlin hold a case per function and no logic. Functions that take a
 * document receive it as a single JSON argument, matching their `*Json` uniffi exports; vault codec documents already
 * carry byte columns as `{ __b64 }`, so they serialize as is. The vault sync engine is driven natively on mobile, so it
 * has no JavaScript session.
 */
export const nativeRustCore: IRustCore = {
  init: async (): Promise<void> => {},

  extractDomain: (url) => call('extractDomain', url),
  extractRootDomain: (domain) => call('extractRootDomain', domain),
  isRpIdAllowedForHost: (rpId, host) => call('isRpIdAllowedForHost', rpId, host),
  isRelatedOriginAllowed: (callerOrigin, origins) => call('isRelatedOriginAllowed', callerOrigin, origins),
  selectFaviconTarget: (urls) => call('selectFaviconTarget', urls),
  filterCredentials: (input) => call('filterCredentialsJson', JSON.stringify(input)),

  generateTotpCode: (secret, unixSeconds, algorithm, digits, period) => call('generateTotpCode', secret, unixSeconds, algorithm, digits, period),

  generatePassword: (settingsJson) => call('generatePassword', settingsJson),
  getDicewareLanguages: () => call('getDicewareLanguages'),
  generateIdentity: (requestJson) => call('generateIdentity', requestJson),
  generateIdentityUsername: (inputJson) => call('generateIdentityUsername', inputJson),
  generateIdentityEmailPrefix: (inputJson) => call('generateIdentityEmailPrefix', inputJson),
  generateRandomEmailPrefix: (length) => call('generateRandomEmailPrefix', length),
  getIdentityLanguages: () => call('getIdentityLanguages'),
  getIdentityAgeRanges: () => call('getIdentityAgeRanges'),

  parseEmailSource: (source) => call('parseEmailSource', base64(source)),
  decodeEmailSource: (source) => callForBytes('decodeEmailSource', base64(source)),
  extractEmailAttachment: (source, index, detachedBody) => callForBytes('extractEmailAttachment', base64(source), index, detachedBody ? base64(detachedBody) : null),
  rebuildEmailSource: (source, detachedBodies) => callForBytes('rebuildEmailSource', base64(source), detachedBodies.map(base64)),

  symmetricDecrypt: (base64Ciphertext, keyBase64) => call('symmetricDecrypt', base64Ciphertext, keyBase64),
  symmetricDecryptBytes: (encrypted, keyBase64) => callForBytes('symmetricDecryptBytes', base64(encrypted), keyBase64),
  symmetricEncryptBytes: (plaintext, keyBase64) => callForBytes('symmetricEncryptBytes', base64(plaintext), keyBase64),
  generateRsaKeyPair: () => notImplementedOnMobile('generateRsaKeyPair', MOBILE_LOGIN_IS_WEB),
  rsaDecrypt: (base64Ciphertext, privateKeyJwk) => callForBytes('rsaDecrypt', base64Ciphertext, privateKeyJwk),
  decryptManifestInvitationName: () => notImplementedOnMobile('decryptManifestInvitationName', 'the account private key stays in the native VaultStore, use NativeVaultManager.decryptManifestInvitationName'),
  accountSigningKeyFingerprint: () => notImplementedOnMobile('accountSigningKeyFingerprint', 'the Account Key stays in the native VaultStore, use NativeVaultManager.getSigningKeyFingerprint'),
  mobileLoginPublicKeyHash: (publicKeyJwk) => call('mobileLoginPublicKeyHash', publicKeyJwk),
  mobileLoginVerificationCode: (publicKeyJwk) => call('mobileLoginVerificationCode', publicKeyJwk),
  mobileLoginOpenApproval: () => notImplementedOnMobile('mobileLoginOpenApproval', MOBILE_LOGIN_IS_WEB),

  pinGenerateSalt: () => notImplementedOnMobile('pinGenerateSalt', PIN_IS_NATIVE),
  pinExtensionSalt: () => notImplementedOnMobile('pinExtensionSalt', 'only the browser extension peppers its PIN salt'),
  pinEncrypt: () => notImplementedOnMobile('pinEncrypt', PIN_IS_NATIVE),
  pinDecrypt: () => notImplementedOnMobile('pinDecrypt', PIN_IS_NATIVE),
  pinIsLocked: () => notImplementedOnMobile('pinIsLocked', PIN_IS_NATIVE),
  pinRegisterFailure: () => notImplementedOnMobile('pinRegisterFailure', PIN_IS_NATIVE),

  avexEncrypt: (avux, password, exportedAt, appVersion) => callForBytes('avexEncrypt', base64(avux), password, exportedAt, appVersion),
  avexParseHeader: () => notImplementedOnMobile('avexParseHeader', AVEX_IMPORT_IS_WEB),
  avexDecrypt: () => notImplementedOnMobile('avexDecrypt', AVEX_IMPORT_IS_WEB),

  argon2DeriveKey: (password, salt, encryptionSettings) => callForBytes('argon2DeriveKey', password, salt, encryptionSettings),
  deriveSrpPasswordHash: (unlockKeyBase64, encryptionType) => call('deriveSrpPasswordHash', unlockKeyBase64, encryptionType),
  openKeyChainWithUnlockKey: (unlockKey, encryptedAccountKey, encryptedVek, encryptedAccountPrivateKey) => call('openKeyChainWithUnlockKey', unlockKey, encryptedAccountKey, encryptedVek, encryptedAccountPrivateKey),
  openKeyChainWithAccountKey: (accountKey, encryptedVek, encryptedAccountPrivateKey) => call('openKeyChainWithAccountKey', accountKey, encryptedVek, encryptedAccountPrivateKey),
  createAccountKeyHierarchy: (unlockKeyBase64) => call('createAccountKeyHierarchyJson', unlockKeyBase64),
  reencryptAccountKey: (encryptedAccountKey, oldUnlockKeyBase64, newUnlockKeyBase64) => call('reencryptAccountKeyJson', encryptedAccountKey, oldUnlockKeyBase64, newUnlockKeyBase64),
  encryptAccountKeyWithUnlockKey: () => notImplementedOnMobile('encryptAccountKeyWithUnlockKey', PASSKEY_UNLOCK_IS_WEB),
  encryptUnlockMethodName: () => notImplementedOnMobile('encryptUnlockMethodName', PASSKEY_UNLOCK_IS_WEB),
  decryptUnlockMethodName: () => notImplementedOnMobile('decryptUnlockMethodName', PASSKEY_UNLOCK_IS_WEB),

  srpGenerateSalt: () => call('srpGenerateSalt'),
  srpDerivePrivateKey: (salt, identity, passwordHash) => call('srpDerivePrivateKey', salt, identity, passwordHash),
  srpDeriveVerifier: (privateKey) => call('srpDeriveVerifier', privateKey),
  srpGenerateEphemeral: () => call('srpGenerateEphemeral'),
  srpDeriveSession: (clientSecret, serverPublic, salt, identity, privateKey) => call('srpDeriveSession', clientSecret, serverPublic, salt, identity, privateKey),
  srpVerifySession: (clientPublic, clientProof, sessionKey, serverProof) => call('srpVerifySession', clientPublic, clientProof, sessionKey, serverProof),

  vaultCodecLogoIdFor: (manifestId, kind, source) => call('vaultCodecLogoIdFor', manifestId, kind, source),
  vaultCodecLogoContentHash: (bytes) => call('vaultCodecLogoContentHash', base64(bytes)),

  createVaultSyncSession: () => notImplementedOnMobile('createVaultSyncSession', 'the vault sync engine is driven natively'),

  passkeyPkcs8ToJwk: (pkcs8Der) => call('passkeyPkcs8ToJwk', base64(pkcs8Der)),
  passkeyP256ScalarToJwk: () => notImplementedOnMobile('passkeyP256ScalarToJwk', 'only the web app imports export files'),
  passkeyEd25519SeedToJwk: () => notImplementedOnMobile('passkeyEd25519SeedToJwk', 'only the web app imports export files'),
};


/**
 * A base64 SVG logo rewritten into simplified SVG markup that react-native-svg draws like a browser, or null when it cannot be drawn.
 */
export async function normalizeSvgLogo(svgBase64: string, dark: boolean): Promise<string | null> {
  const normalized = await call<string | null>('normalizeSvgLogo', svgBase64, dark);
  return normalized === null ? null : Buffer.from(normalized, 'base64').toString('utf-8');
}
