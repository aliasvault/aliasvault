import type { VaultSyncOptions } from '@aliasvault/client/sync/VaultSyncEngine';

/**
 * What a caller asks of a vault sync beyond the engine's own options.
 */
export type SyncVaultRequest = VaultSyncOptions & {
  /**
   * Whether a failure is persisted so the popup can surface it later, defaults to true. Only the login pull
   * opts out: the login page reports the failure itself, and persisting it would report the same failure twice.
   */
  reportErrorToPopup?: boolean;
  /** Wait for a running sync and then run one, instead of queueing a follow-up and returning at once. */
  waitForRunningSync?: boolean;
};
