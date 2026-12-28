/**
 * The vault sync wrapper: one method per engine operation, persisting what the engine reported, and the mapping of
 * its failures into the result the UI reads. The driver below it is VaultSyncEngine, which turns the Rust engine's
 * commands into host actions.
 *
 * When updating this logic, make sure to update the same logic on the other platforms:
 * - core/client/src/sync/VaultSync.ts (shared core client for web app and browser extension)
 * - apps/mobile-app/ios/VaultStoreKit/Services/VaultSync.swift
 * - apps/mobile-app/android/app/src/main/java/net/aliasvault/app/vaultstore/VaultSync.kt
 */

import { CapabilityService } from '../api/CapabilityService';
import { AppErrorCode, extractErrorCode, isErrorCode } from '../api/errors/AppErrorCodes';
import { WebApiService } from '../api/WebApiService';
import { VaultKeyService } from '../auth/VaultKeyService';
import { StorageKeys } from '../constants/StorageKeys';
import { getPlatform } from '../platform/ClientPlatform';
import { devError, devLog, devWarn } from '../platform/Logger';

import { VaultMigrationKind } from './VaultManifestMigration';
import { buildVaultSyncRequest, runVaultSyncEngine } from './VaultSyncEngine';

import type { AcceptSharedManifestInvitationInput, GetLocalManifestMetadataOutput, CreateSharedManifestInput, EmailClaimTransfer, InviteToSharedManifestInput, InviteToSharedManifestOutput, IVaultSyncEngineHost, LogoutReason, LookupAccountFingerprintInput, LookupAccountFingerprintOutput, SharedManifestOutput, GetSharingOverviewOutput, UnavailableManifest, UnshareSharedManifestInput, UpdateSharedManifestInput, VaultSyncEmailDomains, VaultSyncEngineRequest, VaultSyncEngineResult, VaultSyncEngineResultBase, VaultSyncKeyRotationParams, VaultSyncKeyRotationRefusal, VaultSyncKeyRotationResult, VaultSyncMigrateManifestResult, VaultSyncMigrationStatusResult, VaultSyncOperation, VaultSyncOptions, VaultSyncOperationInput, VaultSyncOutputOperation, VaultSyncOperationResult } from './VaultSyncEngine';
import type { SqliteClient } from '../database/SqliteClient';
import type { TranslationKey } from '@aliasvault/i18n';

/**
 * What a failed sync reports, in the form the UI translates for display.
 */
export type SyncErrorDetail = {
  logoutReason?: LogoutReason;
  errorCode?: string;
  error?: string;
  /** The API error code the server refused a request with, when it named one. */
  apiErrorCode?: string;
};

/**
 * Result of a vault sync as the UI reads it.
 */
export type SyncVaultResult = SyncErrorDetail & {
  success: boolean;
  hasNewVault: boolean;
  wasOffline: boolean;
  sqliteBlobUpgradeRequired: boolean;
  manifestMigrationRequired?: boolean;
  requiresLogout: boolean;
};

/**
 * Result of the manifest migration as the UI reads it.
 */
export type MigrateManifestResult = SyncErrorDetail & {
  success: boolean;
  pushed: boolean;
};

/**
 * Result of a key rotation as the UI reads it.
 */
export type KeyRotationOperationResult = SyncErrorDetail & {
  success: boolean;
  accountKey?: string;
  refusal?: VaultSyncKeyRotationRefusal;
  requiresLogout: boolean;
};

/**
 * What every sharing result carries, whichever operation ran.
 */
export type SharingResultBase = SyncErrorDetail & {
  success: boolean;
  /** The API error code the server refused with, which the sharing screen has words for. */
  apiErrorCode?: string;
  /** The vault (or the account's key hierarchy) has to finish upgrading before it can be shared. */
  vaultUpgradeRequired: boolean;
};

/** Result of creating, renaming or joining a shared manifest, or of moving an alias to one. */
export type SharedManifestResult = SharingResultBase & Partial<SharedManifestOutput>;

/** Result of inviting somebody to a shared manifest. */
export type InviteToSharedManifestResult = SharingResultBase & Partial<InviteToSharedManifestOutput>;

/** Result of looking up an account fingerprint. */
export type LookupAccountFingerprintResult = SharingResultBase & Partial<LookupAccountFingerprintOutput>;

/** Result of approving a Login with Mobile request, which reports nothing but success. */
export type ApproveMobileLoginResult = SharingResultBase;

/** Result of any sharing operation, for code that handles them all. */
export type SharingOperationResult = SharedManifestResult & InviteToSharedManifestResult & LookupAccountFingerprintResult;

/** What every engine result may report for the host to persist. */
type PersistableSyncResult = VaultSyncEngineResultBase & {
  serverVersion?: string;
  capabilities?: Record<string, string>;
  manifestInvitationsRevision?: string;
  isOfflineMode?: boolean;
  emailDomains?: VaultSyncEmailDomains;
  unavailableManifests?: UnavailableManifest[];
};

/** The engine's failure fields. */
type EngineFailure = Pick<VaultSyncEngineResult, 'error' | 'errorCode' | 'apiErrorCode' | 'logoutReason'>;

/**
 * The translation key of each logout reason.
 */
const LOGOUT_REASON_KEYS: Record<LogoutReason, TranslationKey> = {
  clientVersionNotSupported: 'common.errors.clientNotSupported',
  serverVersionNotSupported: 'common.errors.serverOutdated',
  vaultVersionIncompatible: 'common.errors.clientOutdated',
  sessionExpired: 'common.errors.sessionExpired',
  passwordChanged: 'common.errors.passwordChanged',
};

/**
 * The translation key of a logout reason.
 * @param reason - the logout reason
 */
export function logoutReasonKey(reason: LogoutReason): TranslationKey {
  return LOGOUT_REASON_KEYS[reason] ?? 'common.errors.unknownError';
}

/**
 * Whether a sync outcome carries a failure the user should be told about.
 * @param detail - the sync outcome
 */
export function hasSyncError(detail: SyncErrorDetail): boolean {
  return detail.logoutReason !== undefined || detail.errorCode !== undefined || detail.error !== undefined;
}

/**
 * Whether a sync failed to bring the local changes to the server.
 * @param result - the sync's result
 */
export function pushFailed(result: SyncVaultResult): boolean {
  return !result.success || result.wasOffline || result.requiresLogout || result.sqliteBlobUpgradeRequired || result.manifestMigrationRequired === true;
}

/**
 * Build a sync result.
 * @param overrides - the fields that differ from an uneventful, successful sync
 */
export function syncResult(overrides: Partial<SyncVaultResult> = {}): SyncVaultResult {
  return { success: true, hasNewVault: false, wasOffline: false, sqliteBlobUpgradeRequired: false, requiresLogout: false, ...overrides };
}

/**
 * Runs the sync engine's operations for one host and persists what each one reported.
 */
export class VaultSync {
  /**
   * The engine run in flight. Runs queue behind it: two runs against the same stored vault overwrite each other's
   * stores and dirty flag.
   */
  private queue: Promise<unknown> = Promise.resolve();

  /**
   * Create the wrapper.
   * @param host - how the engine reaches the local vault and the at-rest blob
   * @param openVault - the open local vault, for the checks that precede an operation
   * @param webApi - the API the engine's HTTP commands run on
   */
  public constructor(private readonly host: IVaultSyncEngineHost, private readonly openVault: () => Promise<SqliteClient>, private readonly webApi: WebApiService = new WebApiService()) {}

  /**
   * Vault sync: status check, then pull (and merge) or push as the server and local revisions decide.
   * @param options - what the caller asks beyond what the revisions decide
   */
  public async syncVault(options: VaultSyncOptions = {}): Promise<SyncVaultResult> {
    try {
      const storage = getPlatform().storage;
      const [username, accessToken, accountKey] = await Promise.all([storage.get<string>(StorageKeys.USERNAME), storage.get<string>(StorageKeys.ACCESS_TOKEN), VaultKeyService.getSessionAccountKey()]);
      if (username === null || accessToken === null) {
        return syncResult({ success: false });
      }
      if (!accountKey) {
        return syncResult({ success: false, errorCode: AppErrorCode.VAULT_LOCKED });
      }

      const result = await this.run<VaultSyncEngineResult>('syncVault', options);
      return {
        success: result.success,
        hasNewVault: result.hasNewVault,
        wasOffline: result.wasOffline,
        sqliteBlobUpgradeRequired: result.sqliteBlobUpgradeRequired,
        manifestMigrationRequired: result.manifestMigrationRequired,
        requiresLogout: result.requiresLogout,
        ...VaultSync.syncError(result),
      };
    } catch (error) {
      return this.failedSync(VaultSync.driverError(error));
    }
  }

  /**
   * Create a shared manifest with a group of its own that this account owns.
   * @param input - the name of the shared manifest
   */
  public async createSharedManifest(input: CreateSharedManifestInput): Promise<SharedManifestResult> {
    return this.runSharingOperation('createSharedManifest', input);
  }

  /**
   * Invite somebody to a shared manifest, handing them its key encrypted for their account keypair. An account
   * fingerprint is checked against the key the server returns, which is then certified.
   * @param input - the shared manifest and the recipient
   */
  public async inviteToSharedManifest(input: InviteToSharedManifestInput): Promise<InviteToSharedManifestResult> {
    return this.runSharingOperation('inviteToSharedManifest', input);
  }

  /**
   * Change the details of a shared manifest (only allowed for the owner of the group).
   * @param input - the shared manifest and the details to change; absent details are kept
   */
  public async updateSharedManifest(input: UpdateSharedManifestInput): Promise<SharedManifestResult> {
    return this.runSharingOperation('updateSharedManifest', input);
  }

  /**
   * Delete a shared manifest nobody else is in, after its owner moved its contents out, so the folder is personal again.
   * The server refuses while anybody else is in it or invited.
   * @param input - the shared manifest and its group
   */
  public async unshareSharedManifest(input: UnshareSharedManifestInput): Promise<SharedManifestResult> {
    return this.runSharingOperation('unshareSharedManifest', input);
  }

  /**
   * Find the account behind an account fingerprint and check the fingerprint against its key. Certifies and invites nothing.
   * @param input - the account fingerprint, and the group of the folder when it is shared already
   */
  public async lookupAccountFingerprint(input: LookupAccountFingerprintInput): Promise<LookupAccountFingerprintResult> {
    return this.runSharingOperation('lookupAccountFingerprint', input);
  }

  /**
   * The sharing overview as the engine fetched and verified it: the shared folders this account is in (each with its
   * group of people), the invitations awaiting an answer with their folder names, and the people verified before.
   * Throws when it cannot be loaded.
   */
  public async getSharingOverview(): Promise<GetSharingOverviewOutput> {
    const result = await this.run<VaultSyncOperationResult>('getSharingOverview', {}, { input: {} });
    if (!result.success || !result.output?.overview) {
      throw new Error(result.error ?? 'The sharing overview could not be loaded');
    }
    return { overview: result.output.overview, invitationNames: result.output.invitationNames ?? {} };
  }

  /**
   * What this device knows about each manifest of the account, as the last pull stored it. Works offline; throws when it cannot be read.
   */
  public async getLocalManifestMetadata(): Promise<GetLocalManifestMetadataOutput> {
    const result = await this.run<VaultSyncOperationResult>('getLocalManifestMetadata', {}, { input: {} });
    if (!result.success || !result.output?.manifests) {
      throw new Error(result.error ?? 'The manifest metadata could not be read');
    }
    return { manifests: result.output.manifests };
  }

  /**
   * Accept an invitation to a shared manifest: the engine checks the certified inviter signed it and signs the grant as
   * this account's own.
   * @param input - the invitation, the inviter's username as shown and their account fingerprint when not certified yet
   */
  public async acceptSharedManifestInvitation(input: AcceptSharedManifestInvitationInput): Promise<SharedManifestResult> {
    return this.runSharingOperation('acceptSharedManifestInvitation', input);
  }

  /**
   * Move email aliases to another manifest in one atomic request.
   * @param transfer - the email addresses with the manifest their item leaves, and the manifest they move to
   */
  public async transferEmailClaim(transfer: EmailClaimTransfer): Promise<SharedManifestResult> {
    return this.runSharingOperation('transferEmailClaim', transfer);
  }

  /**
   * Rotate the account's keys: the engine re-encrypts the personal vault and rewraps every grant under new keys, which
   * the server applies in one transaction. On success the vault and the cached chain are stored under the new keys.
   * @param params - the password proof and the new unlock method and keypair
   */
  public async rotateAccountKeys(params: VaultSyncKeyRotationParams): Promise<KeyRotationOperationResult> {
    try {
      const result = await this.run<VaultSyncKeyRotationResult>('rotateAccountKeys', {}, { keyRotation: params });
      return { success: result.success, accountKey: result.accountKey, refusal: result.refusal, requiresLogout: result.requiresLogout, ...VaultSync.syncError(result) };
    } catch (error) {
      const detail = VaultSync.driverError(error);
      devError(`[KeyRotation] Rotation failed (${detail.errorCode ?? 'no code'}): ${detail.error ?? 'no detail'}`);
      return { success: false, requiresLogout: false, ...detail };
    }
  }

  /**
   * Run one sharing operation.
   * @param operation - the operation
   * @param input - the operation's input
   */
  private async runSharingOperation(operation: VaultSyncOutputOperation, input: VaultSyncOperationInput): Promise<SharingOperationResult> {
    try {
      const result = await this.run<VaultSyncOperationResult>(operation, {}, { input });
      return { success: result.success, manifestId: result.output?.manifestId, username: result.output?.username, alreadyMember: result.output?.alreadyMember, apiErrorCode: result.apiErrorCode, vaultUpgradeRequired: result.vaultUpgradeRequired, ...VaultSync.syncError(result) };
    } catch (error) {
      const detail = VaultSync.driverError(error);
      devError(`[Sharing] ${operation} failed (${detail.errorCode ?? 'no code'}): ${detail.error ?? 'no detail'}`);
      return { success: false, vaultUpgradeRequired: false, ...detail };
    }
  }

  /**
   * Classify the pending manifest migration as the engine sees it. A vault still on the sqlite-blob chain classifies
   * as none; a classification that fails assumes the migration crosses the storage format (the app asks first).
   */
  public async getMigrationStatus(): Promise<VaultMigrationKind> {
    try {
      const status = await this.run<VaultSyncMigrationStatusResult>('getMigrationStatus');
      return status.kind as VaultMigrationKind;
    } catch (error) {
      devWarn('[ManifestMigration] Could not classify the pending migration, assuming it crosses the storage format:', error);
      return VaultMigrationKind.StorageFormatUpgrade;
    }
  }

  /**
   * Bring the local vault onto the current storage model (a schema rebuild after an app update, or the one-time
   * account-key upgrade of a legacy vault) and push it. Driven by the app's upgrade page only: a sync never runs
   * it on its own, because the storage format move signs out every other client that predates the format.
   */
  public async migrateManifest(): Promise<MigrateManifestResult> {
    try {
      if (!await VaultKeyService.getSessionAccountKey()) {
        return { success: false, pushed: false, errorCode: AppErrorCode.VAULT_LOCKED };
      }
      if (await (await this.openVault()).requiresLegacySqliteBlobMigration()) {
        // The sqlite-blob upgrade chain has to bring the vault to 2.0.0 first; the codec cannot canonicalize what came before.
        return { success: false, pushed: false, error: await getPlatform().translate('content.vaultUpgradeRequired') };
      }

      const result = await this.run<VaultSyncMigrateManifestResult>('migrateManifest');
      if (result.success) {
        devLog(result.pushed ? '[ManifestMigration] Migration pushed to the server.' : '[ManifestMigration] Migration stored locally; the vault stays dirty for the next sync.');
      }
      return { success: result.success, pushed: result.pushed, ...VaultSync.syncError(result) };
    } catch (error) {
      return this.failedMigration(VaultSync.driverError(error));
    }
  }

  /**
   * Run one engine operation and persist what it reported.
   * @param operation - the operation
   * @param options - what the caller asks beyond what the engine decides
   * @param overrides - what one operation sets on the request itself: the unlock key resolveVaultKey runs on, or the input of an operation that has its own
   */
  private run<T extends VaultSyncEngineResultBase>(operation: VaultSyncOperation, options: VaultSyncOptions = {}, overrides: Partial<Pick<VaultSyncEngineRequest, 'encryptionKey' | 'input' | 'keyRotation'>> = {}): Promise<T> {
    const run = this.queue.then(async () => {
      const request = { ...await buildVaultSyncRequest(operation, options), ...overrides };
      const result = await runVaultSyncEngine<T>(this.host, request, this.webApi);
      await this.persistSyncResult(result);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /**
   * Persist what the engine reported: server version and capabilities, offline mode, session values it changed, and
   * the server's email domains.
   * @param result - the engine's outcome
   */
  private async persistSyncResult(result: PersistableSyncResult): Promise<void> {
    const storage = getPlatform().storage;
    if (result.serverVersion && result.serverVersion !== '0.0.0') {
      await storage.set(StorageKeys.SERVER_VERSION, result.serverVersion);
    }
    if (result.capabilities) {
      await CapabilityService.storeCapabilities(result.capabilities);
    }
    if (result.manifestInvitationsRevision && result.manifestInvitationsRevision !== await storage.get<string>(StorageKeys.MANIFEST_INVITATIONS_REVISION)) {
      await storage.set(StorageKeys.MANIFEST_INVITATIONS_REVISION, result.manifestInvitationsRevision);
    }
    if (result.isOfflineMode !== undefined) {
      await storage.set(StorageKeys.IS_OFFLINE_MODE, result.isOfflineMode);
    }
    if (result.unavailableManifests) {
      await storage.set(StorageKeys.UNAVAILABLE_MANIFESTS, result.unavailableManifests);
    }
    if (result.emailDomains) {
      await storage.setMany([
        { key: StorageKeys.PUBLIC_EMAIL_DOMAINS, value: result.emailDomains.publicEmailDomainList },
        { key: StorageKeys.PRIVATE_EMAIL_DOMAINS, value: result.emailDomains.privateEmailDomainList },
        { key: StorageKeys.HIDDEN_PRIVATE_EMAIL_DOMAINS, value: result.emailDomains.hiddenPrivateEmailDomainList },
      ]);
    }
  }

  /**
   * A failed sync return.
   * @param detail - the failure
   */
  private failedSync(detail: SyncErrorDetail): SyncVaultResult {
    devError(`[VaultSync] Sync failed (${detail.errorCode ?? 'no code'}): ${detail.error ?? 'no detail'}`);
    return syncResult({ success: false, ...detail });
  }

  /**
   * A failed migration return.
   * @param detail - the failure
   */
  private failedMigration(detail: SyncErrorDetail): MigrateManifestResult {
    devError(`[ManifestMigration] Manifest migration failed (${detail.errorCode ?? 'no code'}): ${detail.error ?? 'no detail'}`);
    return { success: false, pushed: false, ...detail };
  }

  /**
   * An error the driver itself threw (a request it could not build, a command it could not decode).
   * @param error - what was thrown
   */
  private static driverError(error: unknown): SyncErrorDetail {
    const message = error instanceof Error ? error.message : String(error);
    return { errorCode: extractErrorCode(message) ?? AppErrorCode.UNKNOWN_ERROR, error: message };
  }

  /**
   * The engine's failure as the UI names it: the logout reason, or the error code of an ordinary
   * failure. Empty when the result names no failure.
   * @param result - the engine's outcome
   */
  private static syncError(result: EngineFailure): SyncErrorDetail {
    if (!result.error && !result.errorCode && !result.logoutReason) {
      return {};
    }

    devWarn(`[VaultSync] Engine failure (${result.errorCode ?? 'no code'}${result.apiErrorCode ? `, server ${result.apiErrorCode}` : ''}): ${result.error ?? 'no detail'}`);

    if (result.logoutReason) {
      return { logoutReason: result.logoutReason };
    }

    const errorCode = result.errorCode && isErrorCode(result.errorCode) ? result.errorCode : AppErrorCode.UNKNOWN_ERROR;
    return result.apiErrorCode ? { errorCode, error: result.error, apiErrorCode: result.apiErrorCode } : { errorCode, error: result.error };
  }
}
