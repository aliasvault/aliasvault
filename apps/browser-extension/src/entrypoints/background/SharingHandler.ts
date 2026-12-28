/**
 * The sharing operations of the sync engine, which run in the background so they complete when the popup closes mid-flow.
 */

import { WebApiService } from '@aliasvault/client/api/WebApiService';
import { shareFolder, unshareFolder, type ISharedFolderHost, type ShareFolderResult, type UnshareFolderResult } from '@aliasvault/client/sharing/SharedFolderFlow';

import { handleSyncVault, vaultSync, writeVaultAndPush } from '@/entrypoints/background/VaultMessageHandler';

import { logFailure } from '@/utils/Diagnostics';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { InviteToSharedManifestResult, LookupAccountFingerprintResult, SharedManifestResult } from '@aliasvault/client/sync/VaultSync';
import type { AcceptSharedManifestInvitationInput, GetSharingOverviewOutput, InviteToSharedManifestInput, LookupAccountFingerprintInput, UpdateSharedManifestInput } from '@aliasvault/client/sync/VaultSyncEngine';

/**
 * What the shared folder flow needs from the background.
 */
const sharedFolderHost: ISharedFolderHost = {
  engine: vaultSync,
  webApi: new WebApiService(),
  /**
   * Sync with the server.
   */
  syncVault: async () => (await handleSyncVault({ waitForRunningSync: true })).success,
  writeAndPush: writeVaultAndPush,
};

/**
 * The sharing overview from the sync engine. Throws when it cannot be loaded.
 */
export function handleSharingGetOverview(): Promise<GetSharingOverviewOutput> {
  return vaultSync.getSharingOverview();
}

/**
 * Turn a personal folder into a shared folder.
 * @param data - the personal folder and its name.
 */
export function handleSharingShareFolder(data: { folder: FolderRef; name: string }): Promise<ShareFolderResult> {
  return shareFolder(sharedFolderHost, data);
}

/**
 * Turn a shared folder nobody else is in anymore back into a personal one.
 * @param data - the shared manifest and the folder's name.
 */
export function handleSharingUnshareFolder(data: { manifestId: string; name: string }): Promise<UnshareFolderResult> {
  return unshareFolder(sharedFolderHost, data);
}

/**
 * Change the details of a shared manifest this account owns.
 * @param data - the shared manifest and the details to change.
 */
export function handleSharingUpdateManifestDetails(data: UpdateSharedManifestInput): Promise<SharedManifestResult> {
  return vaultSync.updateSharedManifest(data);
}

/**
 * Invite somebody to a shared manifest: by user id when verified before, else by the account fingerprint the user entered.
 * @param data - the shared manifest and the recipient with their username as shown.
 */
export function handleSharingInvite(data: InviteToSharedManifestInput): Promise<InviteToSharedManifestResult> {
  return vaultSync.inviteToSharedManifest(data);
}

/**
 * Find the account behind an account fingerprint, without certifying or inviting it.
 * @param data - the folder's group (none while the folder is still personal) and the account fingerprint.
 */
export function handleSharingLookupFingerprint(data: LookupAccountFingerprintInput): Promise<LookupAccountFingerprintResult> {
  return vaultSync.lookupAccountFingerprint(data);
}

/**
 * Accept an invitation to a shared manifest and pull it in.
 * @param data - the invitation, the inviter's username as shown and their account fingerprint when they are not verified yet.
 */
export async function handleSharingAcceptInvitation(data: AcceptSharedManifestInvitationInput): Promise<SharedManifestResult> {
  const result = await vaultSync.acceptSharedManifestInvitation(data);
  if (result.success) {
    // The invitation is accepted at this point; a failed pull is made up for by the next sync.
    await handleSyncVault().catch(error => logFailure('Sync after accepting a shared manifest invitation failed', error));
  }
  return result;
}
