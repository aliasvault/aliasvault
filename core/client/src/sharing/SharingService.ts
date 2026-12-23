import { VaultKeyService } from '../auth/VaultKeyService';
import { StorageKeys } from '../constants/StorageKeys';
import { getPlatform } from '../platform/ClientPlatform';
import { devWarn } from '../platform/Logger';
import { rustCore } from '../rust/RustCore';

import type { WebApiService } from '../api/WebApiService';
import type { UnavailableManifest } from '../sync/VaultSyncEngine';
import type { PasswordConfirmationChallenge, PasswordConfirmationRequest } from '@aliasvault/models/webapi';

/**
 * Vault sharing logic. A shared manifest is a non-personal VaultManifest server-side, owned by a group and encrypted with its own VEK.
 * All manifests (both personal and shared) get combined into a single local sqlite vault database that this client consumes.
 */

/**
 * The API calls the sharing flows make.
 */
export type SharingApi = Pick<WebApiService, 'get' | 'post' | 'delete'>;

/**
 * Proves the caller's master password to the server by answering its SRP challenge.
 */
export type SrpChallengeResponder = (challenge: PasswordConfirmationChallenge) => Promise<PasswordConfirmationRequest>;

/**
 * Service with static helpers implementing the vault sharing flows.
 */
export class SharingService {
  /**
   * Watch the open invitations to shared folders this account received, whose revision every sync updates.
   * @param callback - called whenever they change.
   * @returns Unwatch function.
   */
  public static watchReceivedInvitations(callback: () => void): () => void {
    return getPlatform().storage.watch<string>(StorageKeys.MANIFEST_INVITATIONS_REVISION, () => callback());
  }

  /**
   * The shared manifests the last sync could not open.
   */
  public static async unavailableManifests(): Promise<UnavailableManifest[]> {
    return await getPlatform().storage.get<UnavailableManifest[]>(StorageKeys.UNAVAILABLE_MANIFESTS) ?? [];
  }

  /**
   * Watch the shared manifests that could not be opened, which every sync updates.
   * @param callback - called with the current list.
   * @returns Unwatch function.
   */
  public static watchUnavailableManifests(callback: (manifests: UnavailableManifest[]) => void): () => void {
    return getPlatform().storage.watch<UnavailableManifest[]>(StorageKeys.UNAVAILABLE_MANIFESTS, manifests => callback(manifests ?? []));
  }

  /**
   * This account's own account fingerprint, derived from its signing private key; null while the vault is locked or the account has no signing key yet.
   */
  public static async ownAccountFingerprint(): Promise<string | null> {
    const [accountKey, encryptedSigningPrivateKey] = await Promise.all([VaultKeyService.getSessionAccountKey(), VaultKeyService.getEncryptedSigningPrivateKey()]);
    if (!accountKey || !encryptedSigningPrivateKey) {
      return null;
    }

    try {
      return await rustCore().accountSigningKeyFingerprint(encryptedSigningPrivateKey, accountKey);
    } catch (error) {
      devWarn('[Sharing] The own signing key did not open, so no account fingerprint can be shown.', error);
      return null;
    }
  }

  /**
   * Take another member's access to one shared manifest away. The server requires proof of the caller's master password.
   * @param webApi - API client to reuse.
   * @param groupId - the group the manifest belongs to.
   * @param manifestId - the shared manifest.
   * @param userId - the member losing access.
   * @param answerChallenge - proves the master password, which each host derives its own way.
   */
  public static async revokeAccess(webApi: SharingApi, groupId: string, manifestId: string, userId: string, answerChallenge: SrpChallengeResponder): Promise<void> {
    const challenge = await webApi.post<object, PasswordConfirmationChallenge>(`groups/${groupId}/manifests/${manifestId}/access/${userId}/revoke/initiate`, {});
    await webApi.post<PasswordConfirmationRequest, void>(`groups/${groupId}/manifests/${manifestId}/access/${userId}/revoke/confirm`, await answerChallenge(challenge), false);
  }

  /**
   * Delete a shared manifest nobody else is in, after its owner moved its contents out, so the folder is personal again.
   * The server refuses while anybody else is in it or invited; it asks for no master password, as nothing is shared anymore.
   * @param webApi - API client to reuse.
   * @param groupId - the group of the shared manifest.
   * @param manifestId - the shared manifest.
   */
  public static async unshareSharedManifest(webApi: SharingApi, groupId: string, manifestId: string): Promise<void> {
    await webApi.post<object, void>(`groups/${groupId}/manifests/${manifestId}/unshare`, {}, false);
  }

  /**
   * Hand back one's own access to a shared manifest. The server requires proof of the caller's master password and
   * refuses this for the group's owner.
   * @param webApi - API client to reuse.
   * @param groupId - the group the manifest belongs to.
   * @param manifestId - the shared manifest.
   * @param answerChallenge - proves the master password, which each host derives its own way.
   */
  public static async leaveSharedManifest(webApi: SharingApi, groupId: string, manifestId: string, answerChallenge: SrpChallengeResponder): Promise<void> {
    const challenge = await webApi.post<object, PasswordConfirmationChallenge>(`groups/${groupId}/manifests/${manifestId}/leave/initiate`, {});
    await webApi.post<PasswordConfirmationRequest, void>(`groups/${groupId}/manifests/${manifestId}/leave/confirm`, await answerChallenge(challenge), false);
  }

  /**
   * Delete a shared manifest for good, taking it away from every member at once. The server requires proof of the
   * caller's master password, so this runs the SRP handshake the account deletion flow also uses.
   * @param webApi - API client to reuse.
   * @param groupId - the group the manifest belongs to.
   * @param manifestId - the shared manifest to delete.
   * @param answerChallenge - proves the master password, which each host derives its own way.
   */
  public static async deleteSharedManifest(webApi: SharingApi, groupId: string, manifestId: string, answerChallenge: SrpChallengeResponder): Promise<void> {
    const challenge = await webApi.post<object, PasswordConfirmationChallenge>(`groups/${groupId}/manifests/${manifestId}/delete/initiate`, {});
    await webApi.post<PasswordConfirmationRequest, void>(`groups/${groupId}/manifests/${manifestId}/delete/confirm`, await answerChallenge(challenge), false);
  }

  /**
   * Withdraw an invitation this group sent that has not been answered yet.
   * @param webApi - API client to reuse.
   * @param invitationId - the invitation to withdraw.
   */
  public static async withdrawInvitation(webApi: SharingApi, invitationId: string): Promise<void> {
    await webApi.delete<void>(`groups/invitations/${invitationId}`);
  }

  /**
   * Remove somebody from the people verified before, so inviting them again takes their account fingerprint.
   * @param webApi - API client to reuse.
   * @param userId - the person to remove.
   */
  public static async removeVerifiedPerson(webApi: SharingApi, userId: string): Promise<void> {
    await webApi.delete<void>(`groups/certifications/${userId}`);
  }

  /**
   * Decline an invitation addressed to this user.
   * @param webApi - API client to reuse.
   * @param invitationId - the invitation to decline.
   */
  public static async declineInvitation(webApi: SharingApi, invitationId: string): Promise<void> {
    await webApi.post<object, void>(`groups/invitations/${invitationId}/decline`, {}, false);
  }
}

export default SharingService;
