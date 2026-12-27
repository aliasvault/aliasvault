import { manifestIdsWithPermission } from '@aliasvault/client/sharing/ManifestPermissions';

import NativeVaultManager from '@/specs/NativeVaultManager';

import type { ApproveMobileLoginResult, InviteToSharedManifestResult, LookupAccountFingerprintResult, SharedManifestResult, SharingResultBase } from '@aliasvault/client/sync/VaultSync';
import type { AcceptSharedManifestInvitationInput, ApproveMobileLoginInput, CachedManifestMetadataOutput, CreateSharedManifestInput, EmailClaimTransfer, InviteToSharedManifestInput, InviteToSharedManifestOutput, LookupAccountFingerprintInput, LookupAccountFingerprintOutput, SharedManifestOutput, SharingOverviewOutput, UpdateSharedManifestInput, VaultSyncSharingInput, VaultSyncSharingOperation } from '@aliasvault/client/sync/VaultSyncEngine';

/** What the native sync engine answers for any sharing operation; its own output is still JSON. */
type NativeSharingResult = Awaited<ReturnType<typeof NativeVaultManager.runSharingOperation>>;

/**
 * The sharing operations of the native sync engine, which holds the keys the JS side never sees. Each takes the input
 * of its own operation and never throws (but for the two reads): a failure is in the result, which `unwrapSharingResult`
 * turns into an error.
 */
export class SharingOperations {
  /**
   * Create a shared manifest, with a group of its own that this account owns.
   * @param input - the name of the shared folder.
   */
  public static async createSharedManifest(input: CreateSharedManifestInput): Promise<SharedManifestResult> {
    const result = await SharingOperations.run('createSharedManifest', input);
    return { ...SharingOperations.outcome(result), ...(SharingOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Invite somebody to a shared manifest, handing them its key encrypted for their account keypair.
   * @param input - the shared manifest and the recipient.
   */
  public static async inviteToSharedManifest(input: InviteToSharedManifestInput): Promise<InviteToSharedManifestResult> {
    const result = await SharingOperations.run('inviteToSharedManifest', input);
    return { ...SharingOperations.outcome(result), ...(SharingOperations.output(result) as Partial<InviteToSharedManifestOutput>) };
  }

  /**
   * Rename a shared manifest.
   * @param input - the shared manifest and its new name.
   */
  public static async updateSharedManifest(input: UpdateSharedManifestInput): Promise<SharedManifestResult> {
    const result = await SharingOperations.run('updateSharedManifest', input);
    return { ...SharingOperations.outcome(result), ...(SharingOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Find the account behind an account fingerprint, without certifying or inviting it.
   * @param input - the account fingerprint, and the group of the folder when it is shared already.
   */
  public static async lookupAccountFingerprint(input: LookupAccountFingerprintInput): Promise<LookupAccountFingerprintResult> {
    const result = await SharingOperations.run('lookupAccountFingerprint', input);
    return { ...SharingOperations.outcome(result), ...(SharingOperations.output(result) as Partial<LookupAccountFingerprintOutput>) };
  }

  /**
   * Accept an invitation to a shared manifest.
   * @param input - the invitation, the inviter's username as shown and their account fingerprint when not verified yet.
   */
  public static async acceptSharedManifestInvitation(input: AcceptSharedManifestInvitationInput): Promise<SharedManifestResult> {
    const result = await SharingOperations.run('acceptSharedManifestInvitation', input);
    return { ...SharingOperations.outcome(result), ...(SharingOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Move an email alias to another manifest.
   * @param input - the alias, its current and new manifest, and the claim version the server reported.
   */
  public static async transferEmailClaim(input: EmailClaimTransfer): Promise<SharedManifestResult> {
    const result = await SharingOperations.run('transferEmailClaim', input);
    return { ...SharingOperations.outcome(result), ...(SharingOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Approve a Login with Mobile request.
   * @param input - the request and the Account Key encrypted for the requesting client.
   */
  public static async approveMobileLogin(input: ApproveMobileLoginInput): Promise<ApproveMobileLoginResult> {
    return SharingOperations.outcome(await SharingOperations.run('approveMobileLogin', input));
  }

  /**
   * The sharing overview from the native sync engine, with the folder names of the received invitations.
   */
  public static async getSharingOverview(): Promise<SharingOverviewOutput> {
    const result = await SharingOperations.run('sharingOverview', {});
    const { overview, invitationNames } = SharingOperations.output(result) as Partial<SharingOverviewOutput>;
    if (!result.success || !overview) {
      throw new Error(result.errorCode ?? 'The sharing overview could not be loaded');
    }
    return { overview, invitationNames: invitationNames ?? {} };
  }

  /**
   * What this device knows about each manifest of the account, from the native sync engine; works offline.
   */
  public static async getCachedManifestMetadata(): Promise<CachedManifestMetadataOutput> {
    const result = await SharingOperations.run('cachedManifestMetadata', {});
    const { manifests } = SharingOperations.output(result) as Partial<CachedManifestMetadataOutput>;
    if (!result.success || !manifests) {
      throw new Error(result.errorCode ?? 'The manifest metadata could not be read');
    }
    return { manifests };
  }

  /**
   * The manifests this account may export.
   */
  public static async getExportableManifestIds(): Promise<string[]> {
    return manifestIdsWithPermission(await SharingOperations.getCachedManifestMetadata(), 'export');
  }

  /**
   * Run one sharing operation of the native sync engine.
   * @param operation - the engine operation.
   * @param input - the operation's input.
   */
  private static run(operation: VaultSyncSharingOperation, input: VaultSyncSharingInput): Promise<NativeSharingResult> {
    return NativeVaultManager.runSharingOperation(operation, JSON.stringify(input));
  }

  /**
   * Whether the operation succeeded and, if not, why: the part every sharing result has.
   * @param result - what the native engine answered.
   */
  private static outcome(result: NativeSharingResult): SharingResultBase {
    return { success: result.success, apiErrorCode: result.apiErrorCode ?? undefined, vaultUpgradeRequired: result.vaultUpgradeRequired, errorCode: result.errorCode ?? undefined };
  }

  /**
   * The operation's own output, which the caller reads as that operation's output type; empty when it failed.
   * @param result - what the native engine answered.
   */
  private static output(result: NativeSharingResult): unknown {
    return result.success && result.outputJson ? JSON.parse(result.outputJson) : {};
  }
}
