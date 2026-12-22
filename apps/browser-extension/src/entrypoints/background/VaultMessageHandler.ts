/* eslint-disable @typescript-eslint/no-explicit-any */

import { AppErrorCode, formatErrorWithCode } from '@aliasvault/client/api/errors/AppErrorCodes';
import { VaultVersionIncompatibleError } from '@aliasvault/client/api/errors/VaultVersionIncompatibleError';
import { WebApiService } from '@aliasvault/client/api/WebApiService';
import { MasterPasswordService } from '@aliasvault/client/auth/MasterPasswordService';
import { VaultKeyService } from '@aliasvault/client/auth/VaultKeyService';
import { isSameItem, manifestForItemIn, type ItemRef } from '@aliasvault/client/database/ItemRef';
import { SqliteClient } from '@aliasvault/client/database/SqliteClient';
import { FaviconService } from '@aliasvault/client/items/FaviconService';
import { getOrCreateDeviceId } from '@aliasvault/client/platform/DeviceId';
import { extractRootDomain, isUrlAlreadyLinked, rustCore } from '@aliasvault/client/rust/RustCore';
import { sharingText } from '@aliasvault/client/sharing/SharingView';
import { clearDirtyScopes, getDirtyScopes } from '@aliasvault/client/sync/VaultDirtyState';
import { vaultRequiresManifestMigration, VaultMigrationKind } from '@aliasvault/client/sync/VaultManifestMigration';
import { type VaultMutationScope, DEFAULT_VAULT_MUTATION_SCOPE, hasUserVisibleScope } from '@aliasvault/client/sync/VaultMutationScope';
import { hasSyncError, syncResult, VaultSync, type FullVaultSyncResult, type SharedManifestDetails, type SharingResultBase, type VaultManifestMigrationResult } from '@aliasvault/client/sync/VaultSync';
import { type EmailClaimTransfer, type InviteToSharedManifestOutput, type IVaultSyncEngineHost, type LookupAccountFingerprintOutput, type SharedManifestOutput, type VaultSyncOptions, type VaultSyncPhase as EngineSyncPhase, type VaultSyncStoreOutcome, type VaultSyncStoreRequest } from '@aliasvault/client/sync/VaultSyncEngine';
import { getVaultSyncHoldReason } from '@aliasvault/client/sync/VaultSyncHold';
import { bytesToBase64 } from '@aliasvault/client/utilities/Base64';
import { getBuiltinLogoSvg } from '@aliasvault/models/icons';
import { FieldKey, ItemTypes, LogoKinds, createSystemField, getFieldValue, getFieldValues, itemTypeSupportsLoginAutofill, type Item } from '@aliasvault/models/vault';

import { clearAllSavePromptState } from '@/entrypoints/background/SavePromptStateHandler';
import { handleClearTwoFactorState } from '@/entrypoints/background/TwoFactorStateHandler';

import { AUTH_STORAGE_KEYS, dirtyScopeStorageKey, SESSION_STORAGE_KEYS, StorageKeys, vaultDataStorageKeys, VAULT_LOCK_STORAGE_KEYS } from '@/utils/constants/storageKeys';
import { devLog } from '@/utils/devLogger/DevLogger';
import { logFailure } from '@/utils/Diagnostics';
import { LocalPreferencesService } from '@/utils/LocalPreferencesService';
import { sendMessage, type VaultBlobStoreOptions } from '@/utils/messaging/ExtensionMessaging';
import { ServiceDetectionUtility } from '@/utils/serviceDetection/ServiceDetectionUtility';
import type { BoolResponse as messageBoolResponse } from '@/utils/types/messaging/BoolResponse';
import type { FullVaultSyncRequest } from '@/utils/types/messaging/FullVaultSyncRequest';
import type { PasswordSettingsResponse as messagePasswordSettingsResponse } from '@/utils/types/messaging/PasswordSettingsResponse';
import type { SaveLoginResponse } from '@/utils/types/messaging/SaveLoginResponse';
import type { VaultSyncPhase } from '@/utils/types/messaging/VaultSyncPhase';
import type { VaultSyncState } from '@/utils/types/messaging/VaultSyncState';
import { decryptVaultBlobBase64, encryptVaultBlobBase64, vaultBlobFromBase64, vaultBlobToBase64 } from '@/utils/VaultBlobBase64Wrapper';

import { t } from '@/i18n/StandaloneI18n';

import type { ItemUsageAction } from '@aliasvault/client/database';
import type { ISqliteDatabase, SqliteValue } from '@aliasvault/client/platform';
import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';
import type { GroupOverviewResponse } from '@aliasvault/models/webapi';

import { storage } from '#imports';

/**
 * Cache for the SqliteClient to avoid repeated decryption and initialization.
 * The cached instance is the single source of truth for the in-memory vault.
 *
 * Cache Strategy:
 * - Local mutations (createCredential, etc.): Work directly on cachedSqliteClient, no cache clearing
 * - New vault from remote (login, sync): Clear cache by setting both to null, WITHOUT closing: an in-flight
 *   flow (e.g. a push holding the client across an HTTP await, or persistLocalVaultMutation reusing the
 *   client it just stored) may legitimately still use the detached instance.
 * - Lock/logout/clear vault: clearInMemoryVaultState().
 */
let cachedSqliteClient: SqliteClient | null = null;
let cachedVaultBlob: string | null = null;

/**
 * Global sync queue state.
 * Prevents multiple simultaneous sync operations and ensures pending changes are synced.
 */
let isSyncInProgress = false;
let hasPendingSync = false;

/**
 * Define Rust sync engine host interface to bridge the engine to the extension.
 */
const syncEngineHost: IVaultSyncEngineHost = {
  /**
   * The open vault. A store clears the cache, so the next call re-opens the blob just stored.
   */
  localDatabase: async (): Promise<ISqliteDatabase> => {
    const sqliteClient = await createVaultSqliteClient();
    const db = sqliteClient.getDb();
    if (!db) {
      throw new Error('Vault database not initialized');
    }
    return {
      /** Run a statement. */
      run: (sql: string, params?: SqliteValue[]): number => db.run(sql, params),
      /** Run a query. */
      query: <T,>(sql: string, params?: SqliteValue[]): T[] => db.query<T>(sql, params),
      /** Run raw SQL. */
      exec: (sql: string): void => db.exec(sql),
      /** Export through the client so it can compact the file first. */
      export: (): Uint8Array => sqliteClient.exportToBytes(),
      /** The cached client owns the database's lifetime. */
      close: (): void => {},
    };
  },
  /**
   * The stored vault blob.
   */
  loadVault: async (): Promise<Uint8Array | null> => {
    const vaultBlobBase64 = await handleGetEncryptedVault();
    return vaultBlobBase64 ? vaultBlobFromBase64(vaultBlobBase64) : null;
  },
  /**
   * Persist a vault blob the engine produced (pulled, merged, reconciled, migrated or re-keyed).
   */
  storeVault: (request: VaultSyncStoreRequest): Promise<VaultSyncStoreOutcome> =>
    handleStoreEncryptedVault({ vaultBlob: vaultBlobToBase64(request.encryptedBlob), markDirty: request.markDirty, expectedMutationSeq: request.expectedMutationSeq }),
  /**
   * Clear the dirty flag unless a mutation raced the sync.
   */
  markClean: async (mutationSeqAtStart: number): Promise<boolean> => (await handleMarkVaultClean({ mutationSeqAtStart })).cleared,
  /**
   * Drop an in-memory vault holding changes no store persisted; the next reader reopens the stored blob.
   */
  discardLocalDatabase: (): void => {
    cachedSqliteClient = null;
    cachedVaultBlob = null;
  },
  /**
   * Show the popup what the sync is doing.
   */
  onPhase: (phase: EngineSyncPhase): void => {
    if (phase === 'pull') {
      broadcastSyncPhase('pull');
      return;
    }
    void getDirtyScopes().then(scopes => {
      if (hasUserVisibleScope(scopes)) {
        broadcastSyncPhase('push');
      }
    });
  },
};

/**
 * The sync operations on the background's vault.
 */
const vaultSync = new VaultSync(syncEngineHost, createVaultSqliteClient);

/**
 * Cleanup the cached decrypted vault database and drop the cache.
 */
function cleanupCachedSqliteClient(): void {
  cachedSqliteClient?.close();
  cachedSqliteClient = null;
  cachedVaultBlob = null;
}

/**
 * Drop all plaintext state the background script holds in memory, on lock, logout and vault clear.
 */
function clearInMemoryVaultState(): void {
  cleanupCachedSqliteClient();
  clearAllSavePromptState();
  handleClearTwoFactorState();
}

/**
 * Check if the user is logged in and if the vault is locked, and also check for both kinds of pending vault.
 */
export async function handleCheckAuthStatus() : Promise<{ isLoggedIn: boolean, isVaultLocked: boolean, requiresLegacySqliteBlobMigration: boolean, requiresManifestMigration: boolean, error?: string }> {
  const [username, accessToken, vaultData, encryptionKey] = await Promise.all([storage.getItem(StorageKeys.USERNAME), storage.getItem(StorageKeys.ACCESS_TOKEN), storage.getItem(StorageKeys.ENCRYPTED_VAULT), handleGetEncryptionKey()]);

  const isLoggedIn = username !== null && accessToken !== null;
  const isVaultLocked = isLoggedIn && (vaultData === null || encryptionKey === null);

  // A locked or logged-out vault can't be opened, so neither upgrade state can be determined.
  if (isVaultLocked || !isLoggedIn) {
    return { isLoggedIn, isVaultLocked, requiresLegacySqliteBlobMigration: false, requiresManifestMigration: false };
  }

  // Vault is unlocked, check for pending migrations
  try {
    const sqliteClient = await createVaultSqliteClient();
    const requiresLegacySqliteBlobMigration = await sqliteClient.requiresLegacySqliteBlobMigration();
    const requiresManifestMigration = await vaultRequiresManifestMigration(sqliteClient);
    return { isLoggedIn, isVaultLocked, requiresLegacySqliteBlobMigration, requiresManifestMigration };
  } catch (error) {
    // If it's a version incompatibility error, we need to handle it specially
    if (error instanceof VaultVersionIncompatibleError) {
      // Return the error so the UI can handle it appropriately (logout user)
      return { isLoggedIn, isVaultLocked, requiresLegacySqliteBlobMigration: false, requiresManifestMigration: false, error: error.message };
    }

    return {
      isLoggedIn,
      isVaultLocked,
      requiresLegacySqliteBlobMigration: false,
      requiresManifestMigration: false,
      error: error instanceof Error ? error.message : await t('common.errors.unknownError')
    };
  }
}

/**
 * Store the session's key in session storage. It is the one secret the session holds: the vault encryption key and the
 * account private key are derived from it and the cached key chain on demand.
 */
export async function handleStoreAccountKey(
  accountKey: string,
) : Promise<messageBoolResponse> {
  try {
    await storage.setItem(StorageKeys.ACCOUNT_KEY, accountKey);
    return { success: true };
  } catch (error) {
    logFailure('Failed to store Account Key', error);
    // E-602: Storage write failed during Account Key store
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownErrorTryAgain'), AppErrorCode.STORAGE_WRITE_FAILED) };
  }
}

/**
 * Store the encryption key derivation parameters in browser storage.
 * These are stored in local: storage to enable offline unlock after browser restart.
 */
export async function handleStoreUnlockKeyDerivationParams(
  params: UnlockKeyDerivationParams,
) : Promise<messageBoolResponse> {
  try {
    await storage.setItem(StorageKeys.UNLOCK_KEY_DERIVATION_PARAMS, params);
    return { success: true };
  } catch (error) {
    logFailure('Failed to store encryption key derivation params', error);
    // E-602: Storage write failed during derivation params store
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownErrorTryAgain'), AppErrorCode.STORAGE_WRITE_FAILED) };
  }
}

/**
 * Lock the vault by clearing only session data.
 * This preserves local vault data so user can unlock again without server.
 */
export async function handleLockVault(): Promise<messageBoolResponse> {
  await storage.removeItems([...VAULT_LOCK_STORAGE_KEYS]);
  clearInMemoryVaultState();

  return { success: true };
}

/**
 * Clear session data: tokens, ephemeral data and the vault itself.
 */
export async function handleClearSession(): Promise<messageBoolResponse> {
  // Clear auth tokens and last sync error
  await storage.removeItems([...AUTH_STORAGE_KEYS]);

  // Clear session-only data (security: encryption key must not persist)
  await storage.removeItems([...SESSION_STORAGE_KEYS]);

  // Clear the vault and every piece of state derived from it (sync bookkeeping, dirty flags, blob cache).
  await storage.removeItems(vaultDataStorageKeys());

  // Reset password unlock failed attempts counter on logout
  await LocalPreferencesService.resetPasswordUnlockFailedAttempts();

  // Cleanup cached sqlite client
  clearInMemoryVaultState();

  return { success: true };
}

/**
 * Clear vault data and username.
 * This removes all persistent vault storage and local preferences.
 */
export async function handleClearVaultData(): Promise<messageBoolResponse> {
  /*
   * Clear vault data and every piece of state derived from it (sync bookkeeping, dirty flags, bucket revisions),
   * plus the username, which a forced logout keeps for the login prefill and a user-initiated logout drops.
   */
  await storage.removeItems([...vaultDataStorageKeys(), StorageKeys.USERNAME]);

  // Clear all local preferences (site settings, login save settings, etc.)
  await LocalPreferencesService.clearAll();

  // Free the decrypted vault held in service-worker memory alongside the persisted data it came from.
  clearInMemoryVaultState();

  return { success: true };
}

/**
 * Get the password settings.
 */
export async function handleGetPasswordSettings(
) : Promise<messagePasswordSettingsResponse> {
  try {
    const sqliteClient = await createVaultSqliteClient();
    const passwordSettings = sqliteClient.settings.getPasswordSettings();

    return { success: true, settings: passwordSettings };
  } catch (error) {
    logFailure('Error getting password settings', error);
    // E-601: Storage read failed
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.STORAGE_READ_FAILED) };
  }
}

/**
 * Get the encryption key for the encrypted vault: derived from the Account Key and the cached key chain,
 * null while the vault is locked.
 */
export async function handleGetEncryptionKey(
) : Promise<string | null> {
  return VaultKeyService.getSessionVaultEncryptionKey();
}

/**
 * Get the encryption key derivation parameters for password change detection and offline mode.
 * These are stored in local: storage to enable offline unlock after browser restart.
 */
export async function handleGetUnlockKeyDerivationParams(
) : Promise<UnlockKeyDerivationParams | null> {
  return MasterPasswordService.getStoredDerivationParams();
}

/**
 * Handle persisting form values to storage.
 * Data is encrypted using the derived key for additional security.
 */
export async function handlePersistFormValues(data: any): Promise<void> {
  const encryptionKey = await handleGetEncryptionKey();
  if (!encryptionKey) {
    // E-504: Encryption key not found
    throw new Error(formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ENCRYPTION_KEY_NOT_FOUND));
  }

  // Always stringify the data properly
  const serializedData = JSON.stringify(data);
  const encryptedData = bytesToBase64(await rustCore().symmetricEncryptBytes(new TextEncoder().encode(serializedData), encryptionKey));
  await storage.setItem(StorageKeys.PERSISTED_FORM_VALUES, encryptedData);
}

/**
 * Handle retrieving persisted form values from storage.
 * Data is decrypted using the derived key.
 */
export async function handleGetPersistedFormValues(): Promise<any | null> {
  const encryptionKey = await handleGetEncryptionKey();
  const encryptedData = await storage.getItem(StorageKeys.PERSISTED_FORM_VALUES) as string | null;

  if (!encryptedData || !encryptionKey) {
    return null;
  }

  try {
    const decryptedData = await rustCore().symmetricDecrypt(encryptedData, encryptionKey);
    return JSON.parse(decryptedData);
  } catch (error) {
    logFailure('Failed to decrypt or parse persisted form values', error);
    return null;
  }
}

/**
 * Handle clearing persisted form values from storage.
 */
export async function handleClearPersistedFormValues(): Promise<void> {
  await storage.removeItem(StorageKeys.PERSISTED_FORM_VALUES);
}

/**
 * Persist a locally-mutated vault and attempt to sync it to the server in the background.
 *
 * This is tolerant to server being offline (in which case the vault state will be stored locally for next sync).
 * @param sqliteClient - the mutated vault
 * @param encryptionKey - the key the local blob is stored under
 */
async function persistLocalVaultMutation(sqliteClient: SqliteClient, encryptionKey: string) : Promise<void> {
  const encryptedVault = await encryptVaultBlobBase64(sqliteClient.exportToBytes(), encryptionKey);
  const scopes = sqliteClient.takeMutationScopes();
  try {
    await handleStoreEncryptedVault({ vaultBlob: encryptedVault, markDirty: true, scopes });
  } catch (error) {
    // The write is still in the local database, so put the scopes back for whichever persist carries it next.
    scopes.forEach(scope => sqliteClient.recordMutationScope(scope));
    throw error;
  }
  cachedSqliteClient = sqliteClient;
  cachedVaultBlob = encryptedVault;

  void handleFullVaultSync().catch(error => {
    logFailure('Background sync after local vault mutation failed', error);
  });
}

/**
 * Create a new sqlite client for the stored vault.
 * Uses a cache to avoid repeated decryption and initialization for read operations.
 * Throws when the vault is missing or locked.
 */
export async function createVaultSqliteClient() : Promise<SqliteClient> {
  // Read from local: storage for persistent vault access
  const encryptedVault = await storage.getItem(StorageKeys.ENCRYPTED_VAULT) as string;
  const encryptionKey = await handleGetEncryptionKey();
  if (!encryptedVault) {
    // E-201: Vault not found in storage
    throw new Error(formatErrorWithCode(await t('common.errors.vaultNotAvailable'), AppErrorCode.VAULT_NOT_FOUND));
  }
  if (!encryptionKey) {
    // E-202: Vault is locked
    throw new Error(formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED));
  }

  // Check if we have a valid cached client
  if (cachedSqliteClient && cachedVaultBlob === encryptedVault) {
    return cachedSqliteClient;
  }

  let decryptedVault: Uint8Array;
  try {
    decryptedVault = await decryptVaultBlobBase64(encryptedVault, encryptionKey);
  } catch {
    // E-203: the stored vault does not decrypt with the session key
    throw new Error(formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.VAULT_DECRYPT_FAILED));
  }

  // Initialize the SQLite client with the decrypted vault
  const sqliteClient = new SqliteClient();
  await sqliteClient.initializeFromBytes(decryptedVault);

  // Cache the client and vault blob
  cachedSqliteClient = sqliteClient;
  cachedVaultBlob = encryptedVault;

  return sqliteClient;
}

/**
 * Get the encrypted vault blob directly (for merge operations).
 */
export async function handleGetEncryptedVault(): Promise<string | null> {
  return await storage.getItem(StorageKeys.ENCRYPTED_VAULT) as string | null;
}

/**
 * Encrypted vault blobs an extension page is sending in chunks, by transfer id (see VaultBlobTransfer).
 */
const pendingVaultBlobTransfers = new Map<string, { chunks: string[]; startedAt: number }>();

/**
 * How long an unfinished transfer is kept, so the chunks of a popup that closed during a save do not stay in memory.
 */
const VAULT_BLOB_TRANSFER_EXPIRY_MS = 60_000;

/**
 * Receive one chunk of an encrypted vault blob an extension page is sending. The last chunk carries the store options:
 * the joined blob is then stored via {@link handleStoreEncryptedVault}, whose result is returned. Earlier chunks return null.
 */
export async function handleStoreEncryptedVaultChunk(request: {
  transferId: string;
  index: number;
  chunk: string;
  commit?: VaultBlobStoreOptions;
}): Promise<{ success: boolean; mutationSequence: number } | null> {
  const now = Date.now();
  for (const [transferId, pending] of pendingVaultBlobTransfers) {
    if (now - pending.startedAt > VAULT_BLOB_TRANSFER_EXPIRY_MS) {
      pendingVaultBlobTransfers.delete(transferId);
    }
  }

  const transfer = pendingVaultBlobTransfers.get(request.transferId) ?? { chunks: [], startedAt: now };
  if (transfer.chunks.length !== request.index) {
    // E-602: earlier chunks are gone, e.g. the service worker restarted or the transfer expired
    pendingVaultBlobTransfers.delete(request.transferId);
    throw new Error(formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.STORAGE_WRITE_FAILED));
  }
  transfer.chunks.push(request.chunk);
  if (!request.commit) {
    pendingVaultBlobTransfers.set(request.transferId, transfer);
    return null;
  }

  pendingVaultBlobTransfers.delete(request.transferId);
  return handleStoreEncryptedVault({ ...request.commit, vaultBlob: transfer.chunks.join('') });
}

/**
 * Store the encrypted vault blob.
 *
 * Two modes:
 * 1. Local mutation (markDirty=true): Always succeeds, increments mutation sequence
 * 2. Sync operation (expectedMutationSeq provided): Only succeeds if no mutations happened
 *    since sync started. This prevents sync from overwriting concurrent local changes.
 *
 * @param request Object with:
 *   - vaultBlob: The encrypted vault data
 *   - markDirty: If true, marks vault as dirty and increments mutation sequence (for local mutations)
 *   - expectedMutationSeq: If provided, only store if current sequence matches (for sync operations)
 * @returns { success, mutationSequence } - success=false if expectedMutationSeq didn't match
 */
export async function handleStoreEncryptedVault(request: {
  vaultBlob: string;
  markDirty?: boolean;
  expectedMutationSeq?: number;
  scopes?: VaultMutationScope[];
  sourceId?: string;
}): Promise<{ success: boolean; mutationSequence: number }> {
  let mutationSequence = await storage.getItem(StorageKeys.MUTATION_SEQUENCE) as number | null ?? 0;

  /*
   * If expectedMutationSeq is provided, this is a sync operation.
   * Reject if mutations happened during sync to avoid overwriting local changes.
   */
  if (request.expectedMutationSeq !== undefined && request.expectedMutationSeq !== mutationSequence) {
    return { success: false, mutationSequence };
  }

  if (request.markDirty) {
    // Increment mutation sequence and mark as dirty.
    mutationSequence++;
  }

  /*
   * Track what changed so the next sync can choose a cheap bucket-only push (e.g. a settings toggle) over a
   * full manifest push. A store that names no scope changed something the repositories do not account for
   * (a raw statement, a migration, a merged vault), which only a full manifest push covers.
   */
  const dirtyScopes = request.scopes?.length ? request.scopes : [DEFAULT_VAULT_MUTATION_SCOPE];

  // Build items to store.
  if (request.markDirty) {
    await storage.setItems([
      { key: StorageKeys.ENCRYPTED_VAULT, value: request.vaultBlob },
      { key: StorageKeys.MUTATION_SEQUENCE, value: mutationSequence },
      { key: StorageKeys.IS_DIRTY, value: true },
      ...dirtyScopes.map(scope => ({ key: dirtyScopeStorageKey(scope), value: true }))
    ]);
  } else {
    await storage.setItem(StorageKeys.ENCRYPTED_VAULT, request.vaultBlob);
  }

  // Clear cache since vault blob changed
  cachedSqliteClient = null;
  cachedVaultBlob = null;

  sendMessage('VAULT_STORED', { sourceId: request.sourceId }).catch(() => {});

  return { success: true, mutationSequence };
}

/**
 * Classify the pending migration status.
 */
export function handleGetVaultMigrationStatus(): Promise<VaultMigrationKind> {
  return vaultSync.getVaultMigrationStatus();
}

/**
 * Upgrade local manifest-v1 storage model to the current schema (if needed) and push it.
 */
export async function handleMigrateVaultManifest(): Promise<VaultManifestMigrationResult> {
  const result = await vaultSync.migrateVaultManifest();
  if (result.success && !result.pushed) {
    // The migrated vault stays dirty; sync it now instead of at the next unrelated trigger.
    void handleFullVaultSync().catch(error => logFailure('Background sync after the vault migration failed', error));
  }
  return result;
}

/**
 * Mark the vault as clean after successful sync.
 * Only clears dirty flag if no mutations happened during sync.
 *
 * @param mutationSeqAtStart - The mutation sequence when sync started
 * @returns Whether the dirty flag was cleared
 */
export async function handleMarkVaultClean(request: {
  mutationSeqAtStart: number;
}): Promise<{ cleared: boolean; currentMutationSeq: number }> {
  const currentMutationSeq = await storage.getItem(StorageKeys.MUTATION_SEQUENCE) as number | null ?? 0;

  if (currentMutationSeq === request.mutationSeqAtStart) {
    // No mutations during sync - safe to mark as clean
    await storage.setItem(StorageKeys.IS_DIRTY, false);
    await clearDirtyScopes();
    return { cleared: true, currentMutationSeq };
  }

  return { cleared: false, currentMutationSeq };
}

/**
 * Get the current sync state.
 */
export async function handleGetSyncState(): Promise<VaultSyncState> {
  const [isDirty, mutationSequence] = await Promise.all([
    storage.getItem(StorageKeys.IS_DIRTY) as Promise<boolean | null>,
    storage.getItem(StorageKeys.MUTATION_SEQUENCE) as Promise<number | null>
  ]);

  return {
    isDirty: isDirty ?? false,
    mutationSequence: mutationSequence ?? 0,
    isSyncInProgress
  };
}

/**
 * Tell any open popup what the current sync is doing. Fire-and-forget: with no popup open there is no
 * receiver and runtime messaging rejects, which is expected and ignored.
 * @param phase - the phase to broadcast
 */
function broadcastSyncPhase(phase: VaultSyncPhase): void {
  sendMessage('VAULT_SYNC_PHASE', { phase }).catch(() => {});
}

/**
 * Persists a sync error message to local storage so the popup can surface it
 * even when the failing sync was triggered from the background (e.g. follow-up
 * syncs after pending mutations). Any other result clears the stored message, so a stale
 * error cannot keep re-opening the dialog after it stopped applying.
 */
async function persistSyncErrorState(result: FullVaultSyncResult): Promise<void> {
  // requiresLogout and wasOffline have dedicated UX: the forced re-login flow and the offline indicator.
  const dedicatedError = result.requiresLogout || result.wasOffline;

  if (hasSyncError(result) && !dedicatedError) {
    await storage.setItem(StorageKeys.LAST_SYNC_ERROR, { logoutReason: result.logoutReason, errorCode: result.errorCode, error: result.error });
  } else {
    await storage.removeItem(StorageKeys.LAST_SYNC_ERROR);
  }
}

/**
 * Full vault sync orchestration that runs entirely in background context.
 * Wraps the internal implementation with sync-error persistence so the popup
 * can show a targeted alert for failures even if it wasn't open at the time.
 * @param options - what the caller asks of the sync beyond what the revisions decide
 */
export async function handleFullVaultSync(options?: FullVaultSyncRequest): Promise<FullVaultSyncResult> {
  const result = await handleFullVaultSyncInternal(options);
  if (options?.reportErrorToPopup !== false) {
    await persistSyncErrorState(result);
  }
  return result;
}

/**
 * Full vault sync which does both push and pull based on revision counters.
 * @param options - what the caller asks of the sync beyond what the revisions decide
 */
async function handleFullVaultSyncInternal(options?: VaultSyncOptions): Promise<FullVaultSyncResult> {
  if (await syncIsOnHold()) {
    return syncResult({ success: false });
  }

  // Check if sync is already in progress
  if (isSyncInProgress) {
    // Mark that we need to sync again after current sync completes
    hasPendingSync = true;
    devLog('[VaultSync] Sync already in progress, queued for retry after completion');
    return syncResult();
  }

  // Mark sync as in progress
  isSyncInProgress = true;
  hasPendingSync = false;

  try {
    return await vaultSync.syncVaultWithServer(options);
  } finally {
    // Reset sync in progress flag
    isSyncInProgress = false;

    // Clear the popup's sync indicator; a follow-up sync below re-announces its own phase.
    broadcastSyncPhase('idle');

    // Check if another sync is needed (mutations happened during this sync).
    if (hasPendingSync) {
      devLog('[VaultSync] Pending mutations detected, triggering follow-up sync');
      hasPendingSync = false;

      handleFullVaultSync().catch(err => {
        logFailure('[VaultSync] Follow-up sync failed', err);
      });
    }
  }
}

/**
 * Whether a sync has to yield to a held sync hold (see VaultSyncHold), logging what it yields to when it does.
 */
async function syncIsOnHold(): Promise<boolean> {
  const reason = await getVaultSyncHoldReason();
  if (reason) {
    devLog(`[VaultSync] Sync refused: on hold for ${reason}.`);
  }
  return reason !== null;
}

/**
 * How a captured login relates to the vault: already stored, a new login, a new password for a stored login, or the login of a
 * stored item that has none yet.
 */
export type CapturedLoginMatch = { kind: 'none' } | { kind: 'new'; logo: string | null } | { kind: 'update' | 'complete'; item: ItemRef; itemName: string; logo: string | null };

/**
 * Whether an item holds a username, email or password, which autofill needs to fill a login form.
 */
export function hasLoginCredentials(item: Item): boolean {
  return [FieldKey.LoginUsername, FieldKey.LoginEmail, FieldKey.LoginPassword].some((key) => (getFieldValue(item, key) ?? '').trim() !== '');
}

/**
 * Whether a captured login may go into an item that has none: a login item holding nothing but its URLs (2FA codes are not fields),
 * such as one created from the autofill popup and saved at once. An item with other data, such as an API key, is never written to.
 */
function isLoginPlaceholder(item: Item): boolean {
  return itemTypeSupportsLoginAutofill(item.ItemType) && (item.Fields ?? []).every(field => field.FieldKey === FieldKey.LoginUrl || [field.Value].flat().every(value => value.trim() === ''));
}

/**
 * The field a captured login identifier is stored in: an email address goes to the email field.
 */
function capturedIdentifierField(username: string): string {
  return username.includes('@') ? FieldKey.LoginEmail : FieldKey.LoginUsername;
}

/**
 * An item's logo as an image source, as the item view draws it: a built-in logo the user picked, else its own logo.
 */
export function itemLogoSrc(item: Item): string | null {
  const builtin = item.LogoInfo?.Kind === LogoKinds.Builtin ? getBuiltinLogoSvg(item.LogoInfo.Source) : null;
  return builtin ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(builtin)}` : SqliteClient.imgSrcFromBytes(item.Logo);
}

/**
 * Whether one of an item's URLs is on `domain` (same host or same root domain).
 */
async function itemIsOnDomain(item: Item, domain: string, rootDomain: string): Promise<boolean> {
  for (const url of getFieldValues(item, FieldKey.LoginUrl)) {
    let itemDomain: string;
    try {
      itemDomain = new URL(url.startsWith('http') ? url : `https://${url}`).hostname.toLowerCase();
    } catch {
      itemDomain = url.toLowerCase();
    }
    if (itemDomain === domain || await extractRootDomain(itemDomain) === rootDomain) {
      return true;
    }
  }
  return false;
}

/**
 * Compare a captured login with the vault items on its domain and the item that filled it.
 * @param login - The domain, username and password that were captured, and the vault item that filled the username.
 */
export async function classifyCapturedLogin(login: { url: string; domain: string; username: string; password: string; filledItem: ItemRef | null }): Promise<CapturedLoginMatch> {
  const sqliteClient = await createVaultSqliteClient();
  const domain = login.domain.toLowerCase();
  const username = login.username.toLowerCase();
  const rootDomain = await extractRootDomain(domain);

  const onDomain: Item[] = [];
  let filledItem: Item | null = null;
  for (const item of sqliteClient.items.getAll()) {
    if (login.filledItem && isSameItem(item, login.filledItem)) {
      filledItem = item;
    }
    if (await itemIsOnDomain(item, domain, rootDomain)) {
      onDomain.push(item);
    }
  }

  // The item that filled the login already holds it, also when that item is saved for another site.
  if (filledItem && getFieldValue(filledItem, FieldKey.LoginPassword) === login.password) {
    return { kind: 'none' };
  }

  const sameUser = username
    ? onDomain.filter(item => (getFieldValue(item, FieldKey.LoginUsername) ?? '').toLowerCase() === username || (getFieldValue(item, FieldKey.LoginEmail) ?? '').toLowerCase() === username)
    : (onDomain.length === 1 && (hasLoginCredentials(onDomain[0]) || isLoginPlaceholder(onDomain[0])) ? onDomain : []);

  if (sameUser.some(item => getFieldValue(item, FieldKey.LoginPassword) === login.password)) {
    return { kind: 'none' };
  }

  const placeholders = onDomain.filter(isLoginPlaceholder);
  const target = sameUser.find(item => filledItem !== null && isSameItem(item, filledItem)) ?? sameUser[0] ?? (placeholders.length === 1 ? placeholders[0] : undefined);
  if (target) {
    const kind = hasLoginCredentials(target) ? 'update' : 'complete';
    return { kind, item: { Id: target.Id, ManifestId: target.ManifestId }, itemName: target.Name ?? '', logo: itemLogoSrc(target) };
  }
  if (!username) {
    return { kind: 'none' };
  }

  // A new item gets the logo the vault already holds for the domain, when there is one; else saving fetches it.
  const storedLogo = await FaviconService.getStoredFavicon(await FaviconService.resolveTarget(login.url), sqliteClient.logos);
  return { kind: 'new', logo: SqliteClient.imgSrcFromBytes(storedLogo ?? undefined) };
}

/**
 * Save a captured login to the vault as a new Login item.
 * @param login - The login details to save.
 * @returns Success status and the new item ID if created.
 */
export async function saveCapturedLogin(login: { serviceName: string; username: string; password: string; url: string; domain: string }): Promise<SaveLoginResponse> {
  const encryptionKey = await handleGetEncryptionKey();
  if (!encryptionKey) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    const sqliteClient = await createVaultSqliteClient();
    const currentDateTime = new Date().toISOString();

    // Only the origin is stored: the path and query of a login page say nothing about the service.
    const url = ServiceDetectionUtility.sanitizeUrl(login.url);
    const fields = [];
    if (url) {
      fields.push(createSystemField(FieldKey.LoginUrl, { value: url }));
    }
    if (login.username) {
      fields.push(createSystemField(capturedIdentifierField(login.username), { value: login.username }));
    }
    fields.push(createSystemField(FieldKey.LoginPassword, { value: login.password }));

    // The logo comes from the server's favicon extraction.
    const newItem = await FaviconService.fetchAndAttachFavicon({
      Id: '', // Will be generated
      ManifestId: manifestForItemIn(null, sqliteClient.getPersonalManifestId()),
      Name: login.serviceName || login.domain,
      ItemType: ItemTypes.Login,
      Fields: fields,
      CreatedAt: currentDateTime,
      UpdatedAt: currentDateTime
    }, login.url, sqliteClient.logos, new WebApiService());

    const created = await sqliteClient.items.create(newItem, [], []);

    // Persist locally and sync in the background (doesn't block when server is offline).
    await persistLocalVaultMutation(sqliteClient, encryptionKey);

    return { success: true, itemId: created.Id, manifestId: created.ManifestId };
  } catch (error) {
    logFailure('Failed to save login credential', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_CREATE_FAILED) };
  }
}

/**
 * Write a captured login into an existing item: the password, and the username when the item has no username or email yet.
 * @param itemRef - The item to update.
 * @param username - The captured username or email, empty when the page had none.
 * @param password - The new password.
 */
export async function updateItemLogin(itemRef: ItemRef, username: string, password: string): Promise<SaveLoginResponse> {
  const encryptionKey = await handleGetEncryptionKey();
  if (!encryptionKey) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  try {
    // Read the item again: the vault may have changed while the prompt was open.
    const sqliteClient = await createVaultSqliteClient();
    const item = sqliteClient.items.getById({ Id: itemRef.Id, ManifestId: itemRef.ManifestId });
    if (!item) {
      return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_UPDATE_FAILED) };
    }

    const hasIdentifier = [FieldKey.LoginUsername, FieldKey.LoginEmail].some((key) => (getFieldValue(item, key) ?? '').trim() !== '');
    const updates: [string, string][] = [[FieldKey.LoginPassword, password]];
    if (username && !hasIdentifier) {
      updates.push([capturedIdentifierField(username), username]);
    }
    for (const [fieldKey, value] of updates) {
      const field = item.Fields?.find(f => f.FieldKey === fieldKey);
      if (field) {
        field.Value = value;
      } else {
        item.Fields = [...(item.Fields ?? []), createSystemField(fieldKey, { value })];
      }
    }

    item.UpdatedAt = new Date().toISOString();
    await sqliteClient.items.update({ Id: item.Id, ManifestId: item.ManifestId }, item, [], [], [], []);

    // Persist locally and sync in the background (doesn't block when server is offline).
    await persistLocalVaultMutation(sqliteClient, encryptionKey);

    return { success: true, itemId: item.Id, manifestId: item.ManifestId };
  } catch (error) {
    logFailure('Failed to update the password of an item', error);
    return { success: false, error: formatErrorWithCode(await t('common.errors.unknownError'), AppErrorCode.ITEM_UPDATE_FAILED) };
  }
}

/**
 * Add the origin of the page to the item's URLs, so it matches that page from now on. A failure is logged and does not block the fill.
 */
export async function addPageUrlToItem(itemRef: ItemRef, pageUrl: string): Promise<void> {
  const url = ServiceDetectionUtility.sanitizeUrl(pageUrl);
  const encryptionKey = await handleGetEncryptionKey();
  if (!url || !encryptionKey) {
    return;
  }

  try {
    // Read the item again: the vault may have changed while the confirmation window was open.
    const sqliteClient = await createVaultSqliteClient();
    const item = sqliteClient.items.getById({ Id: itemRef.Id, ManifestId: itemRef.ManifestId });
    if (!item) {
      return;
    }

    const urlFieldIndex = item.Fields?.findIndex(f => f.FieldKey === FieldKey.LoginUrl);
    if (urlFieldIndex !== undefined && urlFieldIndex >= 0) {
      const existingField = item.Fields![urlFieldIndex];
      const existingUrls = Array.isArray(existingField.Value) ? existingField.Value : (existingField.Value ? [existingField.Value] : []);

      // Compare on host only, so http/https, `www.` and path differences do not store a near-duplicate URL.
      if (await isUrlAlreadyLinked(existingUrls as string[], url)) {
        return;
      }
      item.Fields![urlFieldIndex].Value = [...existingUrls, url];
    } else {
      item.Fields = [...(item.Fields ?? []), createSystemField(FieldKey.LoginUrl, { value: url })];
    }

    item.UpdatedAt = new Date().toISOString();
    await sqliteClient.items.update({ Id: item.Id, ManifestId: item.ManifestId }, item, [], [], [], []);

    // Persist locally and sync in the background (doesn't block when server is offline).
    await persistLocalVaultMutation(sqliteClient, encryptionKey);
  } catch (error) {
    logFailure('Failed to add the page URL to the item', error);
  }
}

/**
 * Record one use of an item: when it was last used, and how often.
 * @param message - The item that was used and what was done with it.
 */
export async function handleRecordItemUsage(
  message: { itemId: string; manifestId: string; action: ItemUsageAction }
): Promise<{ success: boolean }> {
  try {
    const encryptionKey = await handleGetEncryptionKey();
    if (!encryptionKey) {
      return { success: false };
    }

    const sqliteClient = await createVaultSqliteClient();
    if (!sqliteClient.itemStats.recordUsage({ Id: message.itemId, ManifestId: message.manifestId }, message.action, await getOrCreateDeviceId())) {
      // No such item (deleted between use and record); nothing to attribute the use to.
      return { success: false };
    }

    await persistLocalVaultMutation(sqliteClient, encryptionKey);
    return { success: true };
  } catch (error) {
    logFailure('Failed to record item usage', error);
    return { success: false };
  }
}

/**
 * Whether a sharing action succeeded and, if not, why, as the page that asked for it shows it.
 */
export type SharingActionResponse = { success: boolean; error?: string; apiErrorCode?: string };

/** Reply to creating, renaming or joining a shared folder, or moving an alias to one. */
export type SharedManifestResponse = SharingActionResponse & Partial<SharedManifestOutput>;

/** Reply to inviting somebody to a shared folder. */
export type InviteToSharedManifestResponse = SharingActionResponse & Partial<InviteToSharedManifestOutput>;

/** Reply to looking up an account fingerprint. */
export type LookupAccountFingerprintResponse = SharingActionResponse & Partial<LookupAccountFingerprintOutput>;

/**
 * Put the outcome of a sharing engine operation into the words the shared folders page shows.
 * @param result - what the sync engine reported.
 * @param failureMessage - the message for a failure without a more specific reason.
 */
async function sharingActionResponse(result: SharingResultBase, failureMessage: string): Promise<SharingActionResponse> {
  if (result.success) {
    return { success: true };
  }

  if (result.apiErrorCode) {
    return { success: false, apiErrorCode: result.apiErrorCode };
  }

  if (result.vaultUpgradeRequired) {
    return { success: false, error: sharingText.errors.vaultUpgradeRequired };
  }

  if (result.errorCode === AppErrorCode.VAULT_LOCKED) {
    return { success: false, error: formatErrorWithCode(await t('common.errors.vaultIsLocked'), AppErrorCode.VAULT_LOCKED) };
  }

  /*
   * Everything else this can fail on (a vault that will not open, a key that will not import, a server that refuses
   * without a code) collapses into the same sentence otherwise, which leaves nothing to act on. The cause is
   * appended the way the upload path does it.
   */
  const detail = result.error && result.error.length > 0 ? ` [${result.error}]` : '';
  return { success: false, error: `${failureMessage}${detail}` };
}

/**
 * Create a shared folder with this account as its owner; the server creates its group. The sync that follows pushes it,
 * which inviting to it needs.
 *
 * @param message - the folder name.
 */
export async function handleGroupCreateVault(message: { name: string }): Promise<SharedManifestResponse> {
  const result = await vaultSync.createSharedManifest(message.name);
  if (result.success) {
    await handleFullVaultSync().catch(error => logFailure('Background sync after creating a shared manifest failed', error));
  }

  return { ...(await sharingActionResponse(result, sharingText.errors.createVaultFailed)), manifestId: result.manifestId };
}

/**
 * Change the details of a shared folder. The server only accepts it from an administrator of its group.
 *
 * @param message - the group, the manifest, and the details to change.
 */
export async function handleGroupUpdateVault(message: { groupId: string; manifestId: string; details: SharedManifestDetails }): Promise<SharedManifestResponse> {
  const result = await vaultSync.updateSharedManifest(message.groupId, message.manifestId, message.details);
  return { ...(await sharingActionResponse(result, await t('common.errors.unknownErrorTryAgain'))), manifestId: result.manifestId };
}

/**
 * Invite somebody verified before to a shared folder, handing them its key encrypted to their account keypair.
 *
 * @param message - the group, the manifest, and the person being invited with their username as shown.
 */
export async function handleGroupInviteMember(message: { groupId: string; manifestId: string; userId: string; username: string }): Promise<InviteToSharedManifestResponse> {
  const result = await vaultSync.inviteToSharedManifest(message.groupId, message.manifestId, message.userId, message.username);
  return { ...(await sharingActionResponse(result, sharingText.errors.inviteFailed)), manifestId: result.manifestId, username: result.username };
}

/**
 * Find the account behind an account fingerprint and check the fingerprint against its key, without certifying or inviting it.
 *
 * @param message - the folder's group (none while the folder is still personal) and the account fingerprint.
 */
export async function handleGroupLookupAccountFingerprint(message: { groupId?: string; accountFingerprint: string }): Promise<LookupAccountFingerprintResponse> {
  const result = await vaultSync.lookupAccountFingerprint(message.groupId, message.accountFingerprint);
  return { ...(await sharingActionResponse(result, sharingText.errors.inviteFailed)), username: result.username, alreadyMember: result.alreadyMember };
}

/**
 * The sharing overview from the sync engine; null when it cannot be loaded.
 */
export async function handleGroupGetOverview(): Promise<GroupOverviewResponse | null> {
  try {
    return await vaultSync.getSharingOverview();
  } catch {
    return null;
  }
}

/**
 * Invite the account behind an account fingerprint to a shared folder. The sync engine checks the key the server returns
 * against the fingerprint and certifies it first; accepting makes the account a member of the folder's group.
 *
 * @param message - the group, the manifest, the account fingerprint and the username the lookup showed for it.
 */
export async function handleGroupInviteMemberByFingerprint(message: { groupId: string; manifestId: string; accountFingerprint: string; username: string }): Promise<InviteToSharedManifestResponse> {
  const result = await vaultSync.inviteToSharedManifestByFingerprint(message.groupId, message.manifestId, message.accountFingerprint, message.username);
  return { ...(await sharingActionResponse(result, sharingText.errors.inviteFailed)), manifestId: result.manifestId, username: result.username };
}

/**
 * Accept an invitation to a shared manifest: the sync engine signs the grant as this account's own, and the sync that
 * follows pulls the shared manifest.
 *
 * @param message - the invitation, the inviter's username as shown and their account fingerprint, when they are not verified yet.
 */
export async function handleGroupAcceptManifestInvitation(message: { invitationId: string; inviterUsername: string; accountFingerprint?: string }): Promise<SharedManifestResponse> {
  const result = await vaultSync.acceptSharedManifestInvitation(message.invitationId, message.inviterUsername, message.accountFingerprint);
  if (result.success) {
    await handleFullVaultSync();
  }

  return { ...(await sharingActionResponse(result, sharingText.errors.invitationGone)), manifestId: result.manifestId };
}

/**
 * Move an email alias to another manifest, signed with this account's own key.
 *
 * @param message - the alias, its current and new manifest, and the claim version the mailbox reported.
 */
export async function handleEmailClaimTransfer(message: EmailClaimTransfer): Promise<SharedManifestResponse> {
  const result = await vaultSync.transferEmailClaim(message);
  return { ...(await sharingActionResponse(result, await t('common.errors.unknownErrorTryAgain'))), manifestId: result.manifestId };
}

