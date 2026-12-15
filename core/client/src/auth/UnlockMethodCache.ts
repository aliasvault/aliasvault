import { UnlockMethodType, VaultKeyAlgorithm } from '@aliasvault/models/webapi';

import { AppErrorCode, formatErrorWithCode, isErrorCode } from '../api/errors/AppErrorCodes';
import { StorageKeys } from '../constants/StorageKeys';
import { AppInfo } from '../platform/AppInfo';
import { getPlatform } from '../platform/ClientPlatform';
import { runVaultSyncEngine } from '../sync/VaultSyncEngine';

import type { WebApiService } from '../api/WebApiService';
import type { IVaultSyncEngineHost, VaultSyncEngineRequest, VaultSyncEngineResultBase } from '../sync/VaultSyncEngine';
import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';
import type { UnlockMethodsResponse } from '@aliasvault/models/webapi';

/**
 * The master password's cached unlock method.
 */
export type CachedPasswordUnlockMethod = {
  encryptedAccountKey: string | null;
  unlockKeyDerivationParams: UnlockKeyDerivationParams | null;
};

/** Outcome of an engine operation on the cached unlock methods. */
type UnlockMethodsResult = VaultSyncEngineResultBase & { success: boolean; errorCode?: string; error?: string };

/**
 * Refuse a vault command, which the operations on the unlock methods never send.
 */
function noVault(): Promise<never> {
  return Promise.reject(new Error('An operation on the unlock methods has no vault'));
}

/** The algorithms of an encrypted Account Key the Rust core opens (`SUPPORTED_ACCOUNT_KEY_ALGORITHMS` in crypto/tokens.rs). */
const SUPPORTED_ACCOUNT_KEY_ALGORITHMS: readonly string[] = [VaultKeyAlgorithm.Aes256Gcm];

/** The engine host for the operations on the unlock methods, which only use HTTP and state. */
const STATE_ONLY_HOST: IVaultSyncEngineHost = { localDatabase: noVault, loadVault: noVault, storeVault: noVault, markClean: noVault };

/**
 * The account's unlock methods, which the Rust sync engine caches (state `unlockMethods`) so a locked vault can be
 * unlocked offline with any of them. The engine is the only writer: this class reads the cache and asks the engine to
 * refresh it.
 */
export class UnlockMethodCache {
  /**
   * The cached unlock methods, or null before the first refresh.
   */
  public static async cachedUnlockMethods(): Promise<UnlockMethodsResponse | null> {
    return (await getPlatform().storage.get<UnlockMethodsResponse>(StorageKeys.UNLOCK_METHODS)) ?? null;
  }

  /**
   * The master password's cached unlock method, or null when this device holds none.
   * Other platform implementations: VaultStore+Crypto.swift (iOS), VaultCrypto.kt (Android).
   */
  public static async cachedPasswordUnlockMethod(): Promise<CachedPasswordUnlockMethod | null> {
    const methods = await UnlockMethodCache.cachedUnlockMethods();
    if (methods) {
      const password = methods.methods.find(method => method.type === UnlockMethodType.Password);
      return password ? { encryptedAccountKey: password.encryptedAccountKey, unlockKeyDerivationParams: password.unlockKeyDerivationParams } : null;
    }

    // LEGACY: a device that cached these before the unlock method cache. TODO: remove once every device has refreshed its unlock methods (0.33.0+).
    const storage = getPlatform().storage;
    const [encryptedAccountKey, unlockKeyDerivationParams] = await Promise.all([storage.get<string>(StorageKeys.ENCRYPTED_ACCOUNT_KEY), storage.get<UnlockKeyDerivationParams>(StorageKeys.UNLOCK_KEY_DERIVATION_PARAMS)]);
    if (!encryptedAccountKey && !unlockKeyDerivationParams) {
      return null;
    }
    return { encryptedAccountKey: encryptedAccountKey ?? null, unlockKeyDerivationParams: unlockKeyDerivationParams ?? null };
  }

  /**
   * Refuse an encrypted Account Key whose cached unlock method is encrypted with an algorithm this build cannot open.
   * @param encryptedAccountKey - the Account Key encrypted for the unlock method
   * @throws Error with {@link AppErrorCode.VAULT_VERSION_INCOMPATIBLE} for an unknown algorithm.
   */
  public static async assertKnownAlgorithm(encryptedAccountKey: string): Promise<void> {
    const method = (await UnlockMethodCache.cachedUnlockMethods())?.methods.find(candidate => candidate.encryptedAccountKey === encryptedAccountKey);
    if (method?.encryptedAccountKeyAlgorithm && !SUPPORTED_ACCOUNT_KEY_ALGORITHMS.includes(method.encryptedAccountKeyAlgorithm)) {
      throw new Error(formatErrorWithCode(`Unsupported Account Key algorithm '${method.encryptedAccountKeyAlgorithm}'`, AppErrorCode.VAULT_VERSION_INCOMPATIBLE));
    }
  }

  /**
   * Have the sync engine read the unlock methods from the server and cache them.
   * @param webApi - the API client of the session
   * @param unlockKeyDerivationParams - LEGACY: the login's derivation parameters, which a server before 0.33.0 does not list. TODO: remove once the minimum server is 0.33.0+.
   * @throws Error carrying the engine's error code when the refresh fails.
   */
  public static async refresh(webApi: WebApiService, unlockKeyDerivationParams?: UnlockKeyDerivationParams): Promise<void> {
    await UnlockMethodCache.run({ operation: 'refreshUnlockMethods', unlockKeyDerivationParams }, webApi);
  }

  /**
   * Have the sync engine cache the master password's new encrypted Account Key and derivation parameters, right after
   * this device stored them on the server. Not a refresh, because the next sync compares this salt with the server's
   * before it refreshes; a stale salt would log the user out.
   * @param encryptedAccountKey - the Account Key encrypted for the new password
   * @param unlockKeyDerivationParams - the new password's derivation parameters
   * @throws Error carrying the engine's error code when the engine cannot store them.
   */
  public static async storePassword(encryptedAccountKey: string, unlockKeyDerivationParams: UnlockKeyDerivationParams): Promise<void> {
    const { salt, encryptionType, encryptionSettings } = unlockKeyDerivationParams;
    await UnlockMethodCache.run({ operation: 'storePasswordUnlockMethod', encryptedAccountKey, unlockKeyDerivationParams: { salt, encryptionType, encryptionSettings } });
  }

  /**
   * Run an engine operation on the cached unlock methods.
   * @param operation - the operation and its fields
   * @param webApi - the API client of the session, for an operation that reaches the server
   */
  private static async run(operation: Pick<VaultSyncEngineRequest, 'operation' | 'encryptedAccountKey' | 'unlockKeyDerivationParams'>, webApi?: WebApiService): Promise<void> {
    const username = (await getPlatform().storage.get<string>(StorageKeys.USERNAME)) ?? '';
    const request: VaultSyncEngineRequest = { ...operation, username, isDirty: false, mutationSequence: 0, dirtyScopes: [], privateEmailDomains: [], forcePull: false, minServerVersion: AppInfo.MIN_SERVER_VERSION, isOfflineMode: false };
    const result = await runVaultSyncEngine<UnlockMethodsResult>(STATE_ONLY_HOST, request, webApi);
    if (!result.success) {
      const code = result.errorCode && isErrorCode(result.errorCode) ? result.errorCode : AppErrorCode.UNKNOWN_ERROR;
      throw new Error(formatErrorWithCode(result.error ?? 'Updating the cached unlock methods failed', code));
    }
  }
}
