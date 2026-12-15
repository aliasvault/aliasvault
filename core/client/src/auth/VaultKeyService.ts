import { AppErrorCode, extractErrorCode, formatErrorWithCode, isErrorCode } from '../api/errors/AppErrorCodes';
import { StorageKeys } from '../constants/StorageKeys';
import { getPlatform } from '../platform/ClientPlatform';
import { openKeyChainWithAccountKey, openKeyChainWithUnlockKey } from '../rust/RustCore';
import { runWithoutVault } from '../sync/VaultSyncEngine';

import { convertLegacySessionKey } from './LegacyKeyConversion';
import { UnlockMethodCache } from './UnlockMethodCache';

import type { LoginKey } from './UnlockService';
import type { WebApiService } from '../api/WebApiService';
import type { KeyChainOpenResult } from '../rust/RustCoreTypes';
import type { LogoutReason, VaultSyncResolveVaultKeyResult } from '../sync/VaultSyncEngine';
import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';
import type { KeyChainResponse } from '@aliasvault/models/webapi';

/**
 * The keys the Account Key opens.
 */
export type SessionKeys = {
  /** The vault encryption key (VEK). */
  vaultEncryptionKey: string;
  /** The account private key (JWK). */
  accountPrivateKey: string | null;
  /** The Account Key, which the session stores for later unlocks. */
  accountKey: string;
};

/**
 * The key a key chain is opened with: an unlock method's unlock key with the Account Key encrypted for that method, or the
 * Account Key a device unlock method or an earlier login stored.
 */
export type KeyChainKey = { unlockKey: string; encryptedAccountKey: string | null } | { accountKey: string };

/** The app error code of each reason the sync engine refuses a key resolution with a logout. */
const LOGOUT_REASON_ERROR_CODES: Record<LogoutReason, AppErrorCode> = {
  clientVersionNotSupported: AppErrorCode.CLIENT_VERSION_NOT_SUPPORTED,
  serverVersionNotSupported: AppErrorCode.SERVER_VERSION_NOT_SUPPORTED,
  sessionExpired: AppErrorCode.SESSION_EXPIRED,
  passwordChanged: AppErrorCode.KEY_OUT_OF_SYNC,
  vaultVersionIncompatible: AppErrorCode.VAULT_VERSION_INCOMPATIBLE,
};

/**
 * Fetches, caches and opens the account key chain: the KEK opens the Account Key, which opens the VEK and the account
 * keypair.
 */
export class VaultKeyService {
  /**
   * After a login or for an online unlock: have the sync engine (operation `resolveVaultKey`) fetch the account's key
   * chain, refresh the cached unlock methods, open the chain with the key and cache it for offline unlock.
   * @param key - the login's unlock key with its method's encrypted Account Key, or the Account Key a mobile app sent
   * @param webApi - the API client of the session
   * @param unlockKeyDerivationParams - LEGACY: the login's derivation parameters, which a server before 0.33.0 does not list. TODO: remove once the minimum server is 0.33.0+.
   * @returns The Account Key to store for this session; LEGACY: the login's key itself for an account without a key chain.
   * @throws Error with {@link AppErrorCode.UNLOCK_KEY_REJECTED} when the unlock key does not open the chain (wrong password),
   * or {@link AppErrorCode.KEY_OUT_OF_SYNC} when the Account Key does not (a stale key).
   */
  public static async resolveKeyChain(key: LoginKey, webApi: WebApiService, unlockKeyDerivationParams?: UnlockKeyDerivationParams): Promise<string> {
    const keyFields = 'accountKey' in key ? { accountKey: key.accountKey } : { encryptionKey: key.unlockKey, encryptedAccountKey: key.encryptedAccountKey ?? undefined };
    const result = await runWithoutVault<VaultSyncResolveVaultKeyResult>({ operation: 'resolveVaultKey', ...keyFields, unlockKeyDerivationParams }, webApi);
    if (!result.success) {
      throw new Error(formatErrorWithCode(result.error ?? 'Opening the key chain failed', VaultKeyService.resolveFailureCode(result)));
    }

    // LEGACY: an account without a key chain returns no Account Key; its vault key is the login's key, which the session stores instead.
    const accountKey = result.accountKey ?? result.encryptionKey;
    if (!accountKey) {
      throw new Error('The key resolution returned no key');
    }
    return accountKey;
  }

  /**
   * The app error code of a failed key resolution: the engine refuses some with a logout reason instead of an error code.
   */
  private static resolveFailureCode(result: VaultSyncResolveVaultKeyResult): AppErrorCode {
    if (result.logoutReason) {
      return LOGOUT_REASON_ERROR_CODES[result.logoutReason];
    }
    return result.errorCode && isErrorCode(result.errorCode) ? result.errorCode : AppErrorCode.UNKNOWN_ERROR;
  }

  /**
   * Check offline that an unlock key opens the locally cached chain with the Account Key encrypted for its unlock method.
   * @param unlockKey - the unlock key derived from the typed password or a passkey
   * @param encryptedAccountKey - the Account Key encrypted for that unlock method; null for a legacy account without a key chain
   * @returns The Account Key to store for this session.
   * @throws Error with {@link AppErrorCode.UNLOCK_KEY_REJECTED} when the key does not open it (wrong password, another passkey).
   */
  public static async verifyUnlockKey(unlockKey: string, encryptedAccountKey: string | null): Promise<string> {
    return (await VaultKeyService.openKeyChain({ unlockKey, encryptedAccountKey })).accountKey;
  }

  /**
   * The master password's encrypted Account Key from the cached unlock methods; null for a legacy account without a key
   * chain. Online flows refresh the unlock methods first.
   */
  public static async getPasswordEncryptedAccountKey(): Promise<string | null> {
    return (await UnlockMethodCache.cachedPasswordUnlockMethod())?.encryptedAccountKey ?? null;
  }

  /**
   * Check offline that an Account Key a device unlock method (PIN, biometrics) restored opens the locally cached chain.
   * @param accountKey - the restored Account Key
   * @returns The Account Key to store for this session.
   * @throws Error with {@link AppErrorCode.UNLOCK_KEY_REJECTED} when the key does not open the chain (a stale key).
   */
  public static async verifyAccountKey(accountKey: string): Promise<string> {
    return (await VaultKeyService.openKeyChain({ accountKey })).accountKey;
  }

  /**
   * Whether this device holds a key chain, i.e. the account is on the account-key model rather than a legacy account
   * whose unlock key encrypts the vault directly.
   */
  public static async hasLocalVaultKey(): Promise<boolean> {
    const platform = getPlatform();
    if (platform.hasLocalVaultKey) {
      return platform.hasLocalVaultKey();
    }
    return (await platform.storage.get(StorageKeys.ENCRYPTED_VEK) as string | null) !== null;
  }

  /**
   * Whether a failed unlock means the entered password or PIN was wrong. A key chain rejects a wrong key itself;
   * a legacy account has no chain, so there the stored vault failing to decrypt is the only signal.
   * @param code - the error code the unlock failed with
   */
  public static async isWrongUnlockKey(code: AppErrorCode | null): Promise<boolean> {
    if (code === AppErrorCode.UNLOCK_KEY_REJECTED) {
      return true;
    }
    return code === AppErrorCode.VAULT_DECRYPT_FAILED && !await VaultKeyService.hasLocalVaultKey();
  }

  /**
   * The Account Key of the unlocked session, or null when the vault is locked.
   */
  public static async getSessionAccountKey(): Promise<string | null> {
    return (await getPlatform().storage.get(StorageKeys.ACCOUNT_KEY)) as string | null;
  }

  /**
   * The keys of the unlocked session, derived from the Account Key and the cached chain, or null when the vault is
   * locked.
   */
  public static async getSessionKeys(): Promise<SessionKeys | null> {
    const storedKey = await VaultKeyService.getSessionAccountKey();
    if (!storedKey) {
      return null;
    }
    return VaultKeyService.openStoredSessionKey(storedKey);
  }

  /**
   * Open the cached chain with the key the session stores: the Account Key. A session that still holds an unlock key
   * (see LegacyKeyConversion) opens the chain with it as such and stores the Account Key in its place.
   * @param storedKey - the key the session stores
   */
  private static async openStoredSessionKey(storedKey: string): Promise<SessionKeys> {
    try {
      return await VaultKeyService.openKeyChain({ accountKey: storedKey });
    } catch (error) {
      if (!(error instanceof Error) || extractErrorCode(error.message) !== AppErrorCode.UNLOCK_KEY_REJECTED) {
        throw error;
      }
    }
    /*
     * LEGACY: the session holds the master password's unlock key from before the account had a key chain. TODO: remove
     * once all clients run 0.31.0+.
     */
    const keys = await VaultKeyService.openKeyChain({ unlockKey: storedKey, encryptedAccountKey: await VaultKeyService.getPasswordEncryptedAccountKey() });
    await convertLegacySessionKey(storedKey, keys.accountKey);
    return keys;
  }

  /**
   * The vault encryption key of the unlocked session, or null when the vault is locked.
   */
  public static async getSessionVaultEncryptionKey(): Promise<string | null> {
    return (await VaultKeyService.getSessionKeys())?.vaultEncryptionKey ?? null;
  }

  /**
   * The account private key of the unlocked session (JWK), or null when the vault is locked or the account has no keypair yet.
   */
  public static async getSessionAccountPrivateKey(): Promise<string | null> {
    return (await VaultKeyService.getSessionKeys())?.accountPrivateKey ?? null;
  }

  /**
   * The cached account public key, or null when the account has no keypair yet.
   */
  public static async getAccountPublicKey(): Promise<string | null> {
    return (await getPlatform().storage.get(StorageKeys.ACCOUNT_PUBLIC_KEY)) as string | null;
  }

  /**
   * The cached account signing private key, encrypted with the Account Key, or null when the account has no signing key yet.
   */
  public static async getEncryptedSigningPrivateKey(): Promise<string | null> {
    return (await getPlatform().storage.get(StorageKeys.ENCRYPTED_SIGNING_PRIVATE_KEY)) as string | null;
  }

  /**
   * Open the locally cached chain with a stored or typed key. Without a cached chain (account not yet upgraded) the
   * key is the vault encryption key.
   * @param key - an unlock key with its method's encrypted Account Key, or the Account Key
   * @throws Error with {@link AppErrorCode.UNLOCK_KEY_REJECTED} when the key does not open the chain.
   */
  public static async openKeyChain(key: KeyChainKey): Promise<SessionKeys> {
    if (!await VaultKeyService.hasLocalVaultKey()) {
      const keyBase64 = VaultKeyService.keyOf(key);
      return { vaultEncryptionKey: keyBase64, accountPrivateKey: null, accountKey: keyBase64 };
    }
    const storage = getPlatform().storage;
    const [encryptedVek, encryptedAccountPrivateKey] = await Promise.all([
      storage.get<string>(StorageKeys.ENCRYPTED_VEK),
      storage.get<string>(StorageKeys.ENCRYPTED_ACCOUNT_PRIVATE_KEY),
    ]);
    return VaultKeyService.openChain(key, encryptedVek, encryptedAccountPrivateKey);
  }

  /**
   * Walk a chain with an unlock key and its method's encrypted Account Key, or with the Account Key.
   * @param key - an unlock key with its method's encrypted Account Key, or the Account Key
   * @param encryptedVek - the VEK encrypted with the Account Key
   * @param encryptedAccountPrivateKey - the account private key encrypted with the Account Key, or null when the account has none yet
   */
  private static async openChain(key: KeyChainKey, encryptedVek: string | null, encryptedAccountPrivateKey: string | null): Promise<SessionKeys> {
    if (!encryptedVek) {
      throw new Error('Vault key chain is missing the encrypted VEK');
    }

    let opened: KeyChainOpenResult;
    if ('accountKey' in key) {
      opened = await openKeyChainWithAccountKey(key.accountKey, encryptedVek, encryptedAccountPrivateKey);
    } else if (key.encryptedAccountKey) {
      opened = await openKeyChainWithUnlockKey(key.unlockKey, key.encryptedAccountKey, encryptedVek, encryptedAccountPrivateKey);
    } else {
      throw new Error(formatErrorWithCode('The unlock method holds no encrypted Account Key for this key chain', AppErrorCode.KEY_OUT_OF_SYNC));
    }
    switch (opened.status) {
      case 'opened':
        return { vaultEncryptionKey: opened.vaultEncryptionKey, accountPrivateKey: opened.accountPrivateKey, accountKey: opened.accountKey };
      case 'unlockKeyRejected':
      case 'accountKeyRejected':
        // E-206: the key does not open the chain, which for the unlock key means a wrong password.
        throw new Error(formatErrorWithCode('Failed to decrypt key chain', AppErrorCode.UNLOCK_KEY_REJECTED));
      default:
        // E-207: the account key opened, so a failure here is a damaged chain and never a wrong password.
        throw new Error(formatErrorWithCode('Failed to decrypt key chain', AppErrorCode.KEY_CHAIN_UNREADABLE));
    }
  }

  /**
   * The base64 key inside a {@link KeyChainKey}.
   */
  private static keyOf(key: KeyChainKey): string {
    return 'unlockKey' in key ? key.unlockKey : key.accountKey;
  }

  /**
   * Persist the server's key chain for offline unlock. The Account Key encrypted for each unlock method is cached with
   * the unlock methods (see {@link UnlockMethodCache}).
   * @param keyChain - the server's key chain
   */
  public static async cacheKeyChain(keyChain: Omit<KeyChainResponse, 'keyVersion'>): Promise<void> {
    await getPlatform().storage.set(StorageKeys.ENCRYPTED_VEK, keyChain.encryptedVek);

    if (keyChain.accountPublicKey && keyChain.encryptedAccountPrivateKey) {
      await getPlatform().storage.set(StorageKeys.ACCOUNT_PUBLIC_KEY, keyChain.accountPublicKey);
      await getPlatform().storage.set(StorageKeys.ENCRYPTED_ACCOUNT_PRIVATE_KEY, keyChain.encryptedAccountPrivateKey);
    } else {
      await getPlatform().storage.removeMany([StorageKeys.ACCOUNT_PUBLIC_KEY, StorageKeys.ENCRYPTED_ACCOUNT_PRIVATE_KEY]);
    }

    if (keyChain.signingPublicKey && keyChain.encryptedSigningPrivateKey) {
      await getPlatform().storage.setMany([
        { key: StorageKeys.SIGNING_PUBLIC_KEY, value: keyChain.signingPublicKey },
        { key: StorageKeys.ENCRYPTED_SIGNING_PRIVATE_KEY, value: keyChain.encryptedSigningPrivateKey },
      ]);
    } else {
      await getPlatform().storage.removeMany([StorageKeys.SIGNING_PUBLIC_KEY, StorageKeys.ENCRYPTED_SIGNING_PRIVATE_KEY]);
    }
  }
}

export default VaultKeyService;
