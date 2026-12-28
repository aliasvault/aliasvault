import { manifestIdsWithPermission } from '@aliasvault/client/sharing/ManifestPermissions';

import NativeVaultManager from '@/specs/NativeVaultManager';

import type { ApproveMobileLoginResult, InviteToSharedManifestResult, LookupAccountFingerprintResult, SharedManifestResult, SharingResultBase } from '@aliasvault/client/sync/VaultSync';
import type { AcceptSharedManifestInvitationInput, ApproveMobileLoginInput, CreateSharedManifestInput, EmailClaimTransfer, GetLocalManifestMetadataOutput, GetSharingOverviewOutput, InviteToSharedManifestInput, InviteToSharedManifestOutput, LookupAccountFingerprintInput, LookupAccountFingerprintOutput, SharedManifestOutput, UnshareSharedManifestInput, UpdateSharedManifestInput, VaultSyncOperationInput, VaultSyncOutputOperation } from '@aliasvault/client/sync/VaultSyncEngine';

/** What the native sync engine answers for any operation. */
type NativeOperationResult = Awaited<ReturnType<typeof NativeVaultManager.runEngineOperation>>;

/**
 * The operations of the native sync engine. A failure is in the result, only the reads throw.
 */
export class EngineOperations {
  /**
   * Create a shared manifest, with a group of its own that this account owns.
   * @param input - the name of the shared folder.
   */
  public static async createSharedManifest(input: CreateSharedManifestInput): Promise<SharedManifestResult> {
    const result = await EngineOperations.run('createSharedManifest', input);
    return { ...EngineOperations.outcome(result), ...(EngineOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Invite somebody to a shared manifest, handing them its key encrypted for their account keypair.
   * @param input - the shared manifest and the recipient.
   */
  public static async inviteToSharedManifest(input: InviteToSharedManifestInput): Promise<InviteToSharedManifestResult> {
    const result = await EngineOperations.run('inviteToSharedManifest', input);
    return { ...EngineOperations.outcome(result), ...(EngineOperations.output(result) as Partial<InviteToSharedManifestOutput>) };
  }

  /**
   * Rename a shared manifest.
   * @param input - the shared manifest and its new name.
   */
  public static async updateSharedManifest(input: UpdateSharedManifestInput): Promise<SharedManifestResult> {
    const result = await EngineOperations.run('updateSharedManifest', input);
    return { ...EngineOperations.outcome(result), ...(EngineOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Delete a shared manifest nobody else is in, after its contents moved out.
   * @param input - the shared manifest and its group.
   */
  public static async unshareSharedManifest(input: UnshareSharedManifestInput): Promise<SharedManifestResult> {
    const result = await EngineOperations.run('unshareSharedManifest', input);
    return { ...EngineOperations.outcome(result), ...(EngineOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Find the account behind an account fingerprint, without certifying or inviting it.
   * @param input - the account fingerprint, and the group of the folder when it is shared already.
   */
  public static async lookupAccountFingerprint(input: LookupAccountFingerprintInput): Promise<LookupAccountFingerprintResult> {
    const result = await EngineOperations.run('lookupAccountFingerprint', input);
    return { ...EngineOperations.outcome(result), ...(EngineOperations.output(result) as Partial<LookupAccountFingerprintOutput>) };
  }

  /**
   * Accept an invitation to a shared manifest.
   * @param input - the invitation, the inviter's username as shown and their account fingerprint when not verified yet.
   */
  public static async acceptSharedManifestInvitation(input: AcceptSharedManifestInvitationInput): Promise<SharedManifestResult> {
    const result = await EngineOperations.run('acceptSharedManifestInvitation', input);
    return { ...EngineOperations.outcome(result), ...(EngineOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * Move email aliases to another manifest.
   * @param input - the email addresses with the manifest their item leaves, and the manifest they move to.
   */
  public static async transferEmailClaim(input: EmailClaimTransfer): Promise<SharedManifestResult> {
    const result = await EngineOperations.run('transferEmailClaim', input);
    return { ...EngineOperations.outcome(result), ...(EngineOperations.output(result) as Partial<SharedManifestOutput>) };
  }

  /**
   * The sharing overview from the native sync engine, with the folder names of the received invitations.
   */
  public static async getSharingOverview(): Promise<GetSharingOverviewOutput> {
    const result = await EngineOperations.run('getSharingOverview', {});
    const { overview, invitationNames } = EngineOperations.output(result) as Partial<GetSharingOverviewOutput>;
    if (!result.success || !overview) {
      throw new Error(result.errorCode ?? 'The sharing overview could not be loaded');
    }
    return { overview, invitationNames: invitationNames ?? {} };
  }

  /**
   * Approve a Login with Mobile request.
   * @param input - the request and the Account Key encrypted for the requesting client.
   */
  public static async approveMobileLogin(input: ApproveMobileLoginInput): Promise<ApproveMobileLoginResult> {
    return EngineOperations.outcome(await EngineOperations.run('approveMobileLogin', input));
  }

  /**
   * What this device knows about each manifest of the account, from the native sync engine; works offline.
   */
  public static async getLocalManifestMetadata(): Promise<GetLocalManifestMetadataOutput> {
    const result = await EngineOperations.run('getLocalManifestMetadata', {});
    const { manifests } = EngineOperations.output(result) as Partial<GetLocalManifestMetadataOutput>;
    if (!result.success || !manifests) {
      throw new Error(result.errorCode ?? 'The manifest metadata could not be read');
    }
    return { manifests };
  }

  /**
   * The manifests this account may export.
   */
  public static async getExportableManifestIds(): Promise<string[]> {
    return manifestIdsWithPermission(await EngineOperations.getLocalManifestMetadata(), 'export');
  }

  /**
   * Run one operation of the native sync engine.
   * @param operation - the engine operation.
   * @param input - the operation's input.
   */
  private static run(operation: VaultSyncOutputOperation, input: VaultSyncOperationInput): Promise<NativeOperationResult> {
    return NativeVaultManager.runEngineOperation(operation, JSON.stringify(input));
  }

  /**
   * Whether the operation succeeded and, if not, why: the part every result has.
   * @param result - what the native engine answered.
   */
  private static outcome(result: NativeOperationResult): SharingResultBase {
    return { success: result.success, apiErrorCode: result.apiErrorCode ?? undefined, vaultUpgradeRequired: result.vaultUpgradeRequired, errorCode: result.errorCode ?? undefined };
  }

  /**
   * The operation's own output, which the caller reads as that operation's output type; empty when it failed.
   * @param result - what the native engine answered.
   */
  private static output(result: NativeOperationResult): unknown {
    return result.success && result.outputJson ? JSON.parse(result.outputJson) : {};
  }
}
