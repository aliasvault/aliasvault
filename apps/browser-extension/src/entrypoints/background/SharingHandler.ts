/**
 * The sharing operations of the sync engine, which run in the background so they complete when the popup closes mid-flow.
 */

import { apiErrorCodeOf } from '@aliasvault/client/api/errors/ApiRequestError';
import { WebApiService } from '@aliasvault/client/api/WebApiService';
import { SharingService } from '@aliasvault/client/sharing/SharingService';
import { hasOtherPeople, isGroupOwner, sharingView, type SharedFolder } from '@aliasvault/client/sharing/SharingView';

import { handleFullVaultSync, vaultSync, writeVaultAndPush } from '@/entrypoints/background/VaultMessageHandler';

import { logFailure } from '@/utils/Diagnostics';

import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { InviteToSharedManifestResult, LookupAccountFingerprintResult, SharedManifestDetails, SharedManifestResult, SharingResultBase } from '@aliasvault/client/sync/VaultSync';
import type { EmailClaimTransfer, InviteToSharedManifestInput, SharingOverviewOutput } from '@aliasvault/client/sync/VaultSyncEngine';

/** Result of sharing a personal folder: the shared folder it became. */
export type ShareFolderResult = SharingResultBase & { folder?: SharedFolder };

/** Result of reverting a shared folder: the personal folder it became, absent when other people are still in it. */
export type RevertSharedFolderResult = SharingResultBase & { personalFolder?: FolderRef };

/**
 * The result of a step that threw, keeping the API error code the server refused with.
 * @param error - what the step threw.
 */
function failed(error: unknown): SharingResultBase {
  return { success: false, vaultUpgradeRequired: false, apiErrorCode: apiErrorCodeOf(error) ?? undefined };
}

/**
 * Sync with the server, throwing when the sync failed.
 */
async function syncVault(): Promise<void> {
  if (!(await handleFullVaultSync()).success) {
    throw new Error('The vault could not be synced');
  }
}

/**
 * The shared folder of a manifest as the server sees it now, with this account's user id.
 * @param manifestId - the shared manifest.
 */
async function findSharedFolder(manifestId: string): Promise<{ folder: SharedFolder | null; myUserId: string }> {
  const view = sharingView((await vaultSync.getSharingOverview()).overview);
  return { folder: view.folders.find(candidate => candidate.manifest.manifestId.toLowerCase() === manifestId.toLowerCase()) ?? null, myUserId: view.myUserId };
}

/**
 * The sharing overview from the sync engine. Throws when it cannot be loaded.
 */
export function handleSharingGetOverview(): Promise<SharingOverviewOutput> {
  return vaultSync.getSharingOverview();
}

/**
 * Turn a personal folder into a shared folder: a shared manifest is created with the folder's name, the folder's
 * contents move into it and the personal folder is deleted.
 * Other platform implementations: SharedFolderAccessModal.tsx `ensureShared` (web, mobile).
 * @param data - the personal folder and its name.
 */
export async function handleSharingShareFolder(data: { folder: FolderRef; name: string }): Promise<ShareFolderResult> {
  const created = await vaultSync.createSharedManifest(data.name);
  if (!created.success || !created.manifestId) {
    return { ...created, success: false };
  }
  const manifestId = created.manifestId.toLowerCase();

  try {
    // The shared manifest exists on the server at this point; the contents move into it on top of the latest vault.
    await syncVault();
    await writeVaultAndPush(sqliteClient => sqliteClient.folders.moveContentsToManifest(data.folder, manifestId));
    const { folder } = await findSharedFolder(manifestId);
    return folder ? { success: true, vaultUpgradeRequired: false, folder } : { success: false, vaultUpgradeRequired: false };
  } catch (error) {
    logFailure('Failed to share a folder', error);
    return failed(error);
  }
}

/**
 * Turn a shared folder this account owns back into a personal one when nobody else is in it or invited anymore (as the
 * server sees it now): its contents move into a new personal folder with its name, then the empty shared manifest is deleted.
 * Other platform implementations: SharedFolderAccessModal.tsx `revertIfEmpty` (web, mobile).
 * @param data - the shared manifest and the folder's name.
 */
export async function handleSharingRevertFolder(data: { manifestId: string; name: string }): Promise<RevertSharedFolderResult> {
  try {
    const { folder, myUserId } = await findSharedFolder(data.manifestId);
    if (!folder || !isGroupOwner(folder.group) || hasOtherPeople(folder, myUserId)) {
      return { success: true, vaultUpgradeRequired: false };
    }

    // The move is pushed before the shared manifest goes, so the server never deletes contents it still holds.
    const personalFolder = await writeVaultAndPush(sqliteClient => sqliteClient.folders.moveManifestToNewFolder(data.manifestId, data.name));
    await SharingService.unshareSharedManifest(new WebApiService(), folder.group.groupId, data.manifestId);
    await syncVault();
    return { success: true, vaultUpgradeRequired: false, personalFolder };
  } catch (error) {
    logFailure('Failed to turn a shared folder back into a personal one', error);
    return failed(error);
  }
}

/**
 * Change the details of a shared manifest this account owns.
 * @param data - the group, the shared manifest and the details to change.
 */
export function handleSharingUpdateManifest(data: { groupId: string; manifestId: string; details: SharedManifestDetails }): Promise<SharedManifestResult> {
  return vaultSync.updateSharedManifest(data.groupId, data.manifestId, data.details);
}

/**
 * Invite somebody to a shared manifest: by user id when verified before, else by the account fingerprint the user entered.
 * @param data - the shared manifest and the recipient with their username as shown.
 */
export async function handleSharingInvite(data: InviteToSharedManifestInput): Promise<InviteToSharedManifestResult> {
  if (data.userId) {
    return vaultSync.inviteToSharedManifest(data.groupId, data.manifestId, data.userId, data.username);
  }
  return vaultSync.inviteToSharedManifestByFingerprint(data.groupId, data.manifestId, data.accountFingerprint ?? '', data.username);
}

/**
 * Find the account behind an account fingerprint, without certifying or inviting it.
 * @param data - the folder's group (none while the folder is still personal) and the account fingerprint.
 */
export function handleSharingLookupFingerprint(data: { groupId?: string; accountFingerprint: string }): Promise<LookupAccountFingerprintResult> {
  return vaultSync.lookupAccountFingerprint(data.groupId, data.accountFingerprint);
}

/**
 * Accept an invitation to a shared manifest and pull it in.
 * @param data - the invitation, the inviter's username as shown and their account fingerprint when they are not verified yet.
 */
export async function handleSharingAcceptInvitation(data: { invitationId: string; inviterUsername: string; accountFingerprint?: string }): Promise<SharedManifestResult> {
  const result = await vaultSync.acceptSharedManifestInvitation(data.invitationId, data.inviterUsername, data.accountFingerprint);
  if (result.success) {
    // The invitation is accepted at this point; a failed pull is made up for by the next sync.
    await handleFullVaultSync().catch(error => logFailure('Sync after accepting a shared manifest invitation failed', error));
  }
  return result;
}

/**
 * Move an email alias to another manifest.
 * @param data - the alias, its current and new manifest, and the claim version the mailbox reported.
 */
export function handleEmailTransferClaim(data: EmailClaimTransfer): Promise<SharedManifestResult> {
  return vaultSync.transferEmailClaim(data);
}
