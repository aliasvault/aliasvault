import NativeVaultManager from '@/specs/NativeVaultManager';

import type { GroupOverviewResponse } from '@aliasvault/models/webapi';
import type { AcceptSharedManifestInvitationInput, ApproveMobileLoginInput, CreateSharedManifestInput, EmailClaimTransfer, InviteToSharedManifestInput, LookupAccountFingerprintInput, UpdateSharedManifestInput, VaultSyncSharingInput, VaultSyncSharingOperation } from '@aliasvault/client/sync/VaultSyncEngine';

/** What a native sharing operation answers. */
export type NativeSharingResult = Awaited<ReturnType<typeof NativeVaultManager.runSharingOperation>>;

/**
 * The sharing operations of the native sync engine, which holds the keys the JS side never sees. Each takes the input
 * of its own operation and never throws (but for the overview): a failure is in the result, which `unwrapSharingResult`
 * turns into an error.
 */
export class SharingOperations {
  /**
   * Run one sharing operation of the native sync engine.
   * @param operation - the engine operation.
   * @param input - the operation's input.
   */
  private static run(operation: VaultSyncSharingOperation, input: VaultSyncSharingInput): Promise<NativeSharingResult> {
    return NativeVaultManager.runSharingOperation(operation, JSON.stringify(input));
  }

  /**
   * Create a shared manifest, with a group of its own that this account owns.
   * @param input - the name of the shared folder.
   */
  public static createSharedManifest(input: CreateSharedManifestInput): Promise<NativeSharingResult> {
    return SharingOperations.run('createSharedManifest', input);
  }

  /**
   * Invite somebody to a shared manifest, handing them its key encrypted for their account keypair.
   * @param input - the shared manifest and the recipient.
   */
  public static inviteToSharedManifest(input: InviteToSharedManifestInput): Promise<NativeSharingResult> {
    return SharingOperations.run('inviteToSharedManifest', input);
  }

  /**
   * Rename a shared manifest.
   * @param input - the shared manifest and its new name.
   */
  public static updateSharedManifest(input: UpdateSharedManifestInput): Promise<NativeSharingResult> {
    return SharingOperations.run('updateSharedManifest', input);
  }

  /**
   * Find the account behind an account fingerprint, without certifying or inviting it.
   * @param input - the account fingerprint, and the group of the folder when it is shared already.
   */
  public static lookupAccountFingerprint(input: LookupAccountFingerprintInput): Promise<NativeSharingResult> {
    return SharingOperations.run('lookupAccountFingerprint', input);
  }

  /**
   * Accept an invitation to a shared manifest.
   * @param input - the invitation, the inviter's username as shown and their account fingerprint when not verified yet.
   */
  public static acceptSharedManifestInvitation(input: AcceptSharedManifestInvitationInput): Promise<NativeSharingResult> {
    return SharingOperations.run('acceptSharedManifestInvitation', input);
  }

  /**
   * Move an email alias to another manifest.
   * @param input - the alias, its current and new manifest, and the claim version the server reported.
   */
  public static transferEmailClaim(input: EmailClaimTransfer): Promise<NativeSharingResult> {
    return SharingOperations.run('transferEmailClaim', input);
  }

  /**
   * Approve a Login with Mobile request.
   * @param input - the request and the Account Key encrypted for the requesting client.
   */
  public static approveMobileLogin(input: ApproveMobileLoginInput): Promise<NativeSharingResult> {
    return SharingOperations.run('approveMobileLogin', input);
  }

  /**
   * The sharing overview from the native sync engine.
   */
  public static async getSharingOverview(): Promise<GroupOverviewResponse> {
    const result = await SharingOperations.run('sharingOverview', {});
    if (!result.success || !result.overviewJson) {
      throw new Error(result.error ?? 'The sharing overview could not be loaded');
    }
    return JSON.parse(result.overviewJson) as GroupOverviewResponse;
  }
}
