import { unwrapSharingResult } from '@/utils/SharingErrors';

import NativeVaultManager from '@/specs/NativeVaultManager';

import type { GroupOverviewResponse } from '@aliasvault/models/webapi';
import type { VaultSyncSharingInputs, VaultSyncSharingOperation } from '@aliasvault/client/sync/VaultSyncEngine';

/** What a native sharing operation answers. */
export type NativeSharingResult = Awaited<ReturnType<typeof NativeVaultManager.runSharingOperation>>;

/**
 * Run one of the native sync engine's sharing operations, which hold the keys the JS side never sees.
 * @param operation - the engine operation.
 * @param input - the operation's input.
 * @param fallback - the message for a failure without a more specific reason.
 */
export async function runSharingOperation<Operation extends VaultSyncSharingOperation>(operation: Operation, input: VaultSyncSharingInputs[Operation], fallback: string): Promise<NativeSharingResult> {
  return unwrapSharingResult(await NativeVaultManager.runSharingOperation(operation, JSON.stringify(input)), fallback);
}

/**
 * The sharing overview from the native sync engine.
 */
export async function loadSharingOverview(): Promise<GroupOverviewResponse> {
  const result = await NativeVaultManager.runSharingOperation('sharingOverview', JSON.stringify({} satisfies VaultSyncSharingInputs['sharingOverview']));
  if (!result.success || !result.overviewJson) {
    throw new Error(result.error ?? 'The sharing overview could not be loaded');
  }
  return JSON.parse(result.overviewJson) as GroupOverviewResponse;
}
