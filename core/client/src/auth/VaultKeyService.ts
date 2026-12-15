import { UnlockMethodType, type KeyChainResponse, type VaultKeyGetResponse } from '@aliasvault/models/webapi';

import { ApiRequestError } from '../api/errors/ApiRequestError';
import { AppErrorCode, extractErrorCode, formatErrorWithCode } from '../api/errors/AppErrorCodes';
import { WebApiService } from '../api/WebApiService';
import { StorageKeys } from '../constants/StorageKeys';
import { getPlatform } from '../platform/ClientPlatform';
import { openKeyChainWithAccountKey, openKeyChainWithUnlockKey } from '../rust/RustCore';

import { convertLegacySessionKey } from './LegacyKeyConversion';
import { UnlockMethodCache } from './UnlockMethodCache';

import type { KeyChainOpenResult } from '../rust/RustCoreTypes';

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

/**
 * Fetches, caches and opens the account key chain: the KEK opens the Account Key, which opens the VEK and the account
 * keypair.
 */
export class VaultKeyService {
  /**
   * Fetch the account's key chain from the server.
   * @param webApi - the API client to use (popup context passes its own instance; background creates one)
   * @returns The key chain; null for a legacy account without one.
   */
  public static async fetchKeyChain(webApi?: WebApiService): Promise<KeyChainResponse | null> {
    const api = webApi ?? new WebApiService();
    try {
      const keyChain = await api.get<KeyChainResponse>('KeyChain');
      return keyChain.encryptedVek ? keyChain : null;
    } catch (e) {
      if (!VaultKeyService.isNotFound(e)) {
        throw e;
      }
    }

    // LEGACY: a server before 0.33.0 serves the key chain bundled with the master password's. TODO: remove once the minimum server is 0.33.0+.
    const { vaultKey } = await api.get<VaultKeyGetResponse>(`VaultKey/${UnlockMethodType.Password}`);
    if (!vaultKey?.encryptedVek) {
      return null;
    }
    const { encryptedVek, keyVersion, accountPublicKey, encryptedAccountPrivateKey, signingPublicKey, encryptedSigningPrivateKey } = vaultKey;
    return { encryptedVek, keyVersion: keyVersion ?? 0, accountPublicKey, encryptedAccountPrivateKey, signingPublicKey, encryptedSigningPrivateKey };
  }

  /**
   * Whether a request failed because the server does not have the endpoint.
   */
  private static isNotFound(error: unknown): boolean {
    return (error instanceof ApiRequestError && error.statusCode === 404) || (error instanceof Error && error.message.includes('status: 404'));
  }

  /**
   * Right after authentication: check that the key opens the account's key chain the server holds and cache the chain
   * for offline unlock.
   * @param key - an unlock key with its method's encrypted Account Key, or the Account Key a mobile app sent
   * @param keyChain - the server's key chain, from {@link fetchKeyChain}
   * @returns The Account Key to store for this session.
   * @throws Error with {@link AppErrorCode.UNLOCK_KEY_REJECTED} when the unlock key does not open the chain (wrong password),
   * or {@link AppErrorCode.KEY_OUT_OF_SYNC} when the Account Key does not (a stale key).
   */
  public static async refreshKeyChain(key: KeyChainKey, keyChain: KeyChainResponse | null): Promise<string> {
    if (!keyChain) {
      // Sanity check: a server without the key chain this device holds is behind the session.
      if (await VaultKeyService.hasLocalVaultKey()) {
        throw new Error(formatErrorWithCode('The server holds no key chain for this account', AppErrorCode.KEY_OUT_OF_SYNC));
      }
      await getPlatform().storage.removeMany([StorageKeys.ENCRYPTED_VEK, StorageKeys.ENCRYPTED_ACCOUNT_KEY, StorageKeys.ACCOUNT_PUBLIC_KEY, StorageKeys.ENCRYPTED_ACCOUNT_PRIVATE_KEY, StorageKeys.SIGNING_PUBLIC_KEY, StorageKeys.ENCRYPTED_SIGNING_PRIVATE_KEY]);
      return VaultKeyService.keyOf(key);
    }

    if ('unlockKey' in key && key.encryptedAccountKey) {
      await UnlockMethodCache.assertKnownAlgorithm(key.encryptedAccountKey);
    }

    let keys: SessionKeys;
    try {
      keys = await VaultKeyService.openChain(key, keyChain.encryptedVek, null);
    } catch (error) {
      // An Account Key the server's chain rejects is stale (the keys changed since it was stored), never a wrong password.
      if ('accountKey' in key && error instanceof Error && extractErrorCode(error.message) === AppErrorCode.UNLOCK_KEY_REJECTED) {
        throw new Error(formatErrorWithCode('The Account Key does not open the key chain the server holds', AppErrorCode.KEY_OUT_OF_SYNC));
      }
      throw error;
    }

    /*
     * LEGACY: a device holding a vault under the master password's unlock key but no chain yet (the account was upgraded
     * on another device) stays a legacy session; its first sync caches the chain and re-encrypts the stored vault under
     * the VEK. Only the key that opened the password's encrypted Account Key can be that vault key.
     * TODO: remove once every account has upgraded to 0.31.0+.
     */
    const isPasswordKey = 'unlockKey' in key && key.encryptedAccountKey === await VaultKeyService.getPasswordEncryptedAccountKey();
    if (isPasswordKey && !await VaultKeyService.hasLocalVaultKey() && await getPlatform().storage.get(StorageKeys.ENCRYPTED_VAULT) !== null) {
      return key.unlockKey;
    }

    await VaultKeyService.cacheKeyChain(keyChain);
    return keys.accountKey;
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
