import { apiErrorCodeOf } from '../api/errors/ApiRequestError';
import { isExpectedFailure } from '../api/errors/ExpectedFailure';
import { logDefect, logExpected } from '../utilities/Diagnostics';

import { hasOtherPeople, isGroupOwner, sharingView, type SharedFolder } from './SharingView';

import type { IDatabaseClient } from '../database/BaseRepository';
import type { FolderRef, FolderRepository } from '../database/repositories/FolderRepository';
import type { SharingResultBase, VaultSync } from '../sync/VaultSync';
import type { LeavingEmail } from '../sync/VaultSyncEngine';

/** The vault client's folder moves between manifests. */
export type FolderMoves = Pick<IDatabaseClient, 'getPersonalManifestId'> & { folders: Pick<FolderRepository, 'getLoginEmails' | 'moveContentsToManifest' | 'moveManifestToNewFolder'> };

/**
 * What turning a folder into a shared one and back needs from the host app.
 */
export interface ISharedFolderHost {
  /** The sync engine's sharing operations. */
  engine: Pick<VaultSync, 'createSharedManifest' | 'getSharingOverview' | 'transferEmailClaim' | 'unshareSharedManifest'>;

  /** Sync with the server; false when it failed. */
  syncVault(): Promise<boolean>;

  /** Run one change on the latest local vault, store it and push it. Must throw unless the change reached the server. */
  writeAndPush<T>(change: (vault: FolderMoves) => Promise<T>): Promise<T>;
}

/** Result of sharing a personal folder: the shared folder it became. */
export type ShareFolderResult = SharingResultBase & { folder?: SharedFolder };

/** Result of unsharing a shared folder: the personal folder it became. */
export type UnshareFolderResult = SharingResultBase & { personalFolder?: FolderRef };

/** The aliases could not move, so nothing did. */
class AliasesRefusedError extends Error {
  /**
   * Create the error.
   * @param result - what the engine reported.
   */
  public constructor(public readonly result: SharingResultBase) {
    super('The email aliases could not be moved');
  }
}

/**
 * Move the aliases among the emails to another manifest, ahead of their items, so no email is refused in between.
 * @param host - the host app.
 * @param aliases - the emails that leave.
 * @param manifestId - the manifest they move to.
 */
async function moveAliases(host: ISharedFolderHost, aliases: LeavingEmail[], manifestId: string): Promise<void> {
  const result = await host.engine.transferEmailClaim({ manifestId, aliases });
  if (!result.success) {
    throw new AliasesRefusedError(result);
  }
}

/**
 * Report a step that threw, keeping the API error code the server refused with.
 * @param message - what failed.
 * @param error - what the step threw.
 */
function failed(message: string, error: unknown): SharingResultBase {
  if (error instanceof AliasesRefusedError) {
    logExpected(message, error);
    return error.result;
  }
  (isExpectedFailure(error) ? logExpected : logDefect)(message, error);
  return { success: false, vaultUpgradeRequired: false, apiErrorCode: apiErrorCodeOf(error) ?? undefined };
}

/**
 * The shared folder of a manifest as the server sees it now, with this account's user id.
 * @param host - the host app.
 * @param manifestId - the shared manifest.
 */
async function findSharedFolder(host: ISharedFolderHost, manifestId: string): Promise<{ folder: SharedFolder | undefined; myUserId: string }> {
  const { folders, myUserId } = sharingView((await host.engine.getSharingOverview()).overview);
  return { folder: folders.find(candidate => candidate.manifest.manifestId.toLowerCase() === manifestId.toLowerCase()), myUserId };
}

/**
 * Turn a personal folder into a shared folder: a shared manifest is created with the folder's name, the folder's
 * contents move into it with their email aliases and the personal folder is deleted.
 * @param host - the host app.
 * @param data - the personal folder and its name.
 */
export async function shareFolder(host: ISharedFolderHost, data: { folder: FolderRef; name: string }): Promise<ShareFolderResult> {
  try {
    const created = await host.engine.createSharedManifest({ name: data.name });
    if (!created.success || !created.manifestId) {
      return { ...created, success: false };
    }
    const manifestId = created.manifestId.toLowerCase();

    // The shared manifest exists on the server at this point; the contents move into it on top of the latest vault.
    if (!await host.syncVault()) {
      throw new Error('The vault could not be synced');
    }
    try {
      await host.writeAndPush(async vault => {
        await moveAliases(host, await vault.folders.getLoginEmails(data.folder.ManifestId, data.folder.Id), manifestId);
        return vault.folders.moveContentsToManifest(data.folder, manifestId);
      });
    } catch (error) {
      if (error instanceof AliasesRefusedError) {
        // Nothing moved into the new shared folder yet, so it is taken away again.
        const { folder: empty } = await findSharedFolder(host, manifestId);
        if (empty) {
          await host.engine.unshareSharedManifest({ groupId: empty.group.groupId, manifestId });
          await host.syncVault();
        }
      }
      throw error;
    }
    const { folder } = await findSharedFolder(host, manifestId);
    return { success: folder !== undefined, vaultUpgradeRequired: false, folder };
  } catch (error) {
    return failed('[Sharing] Failed to share a folder', error);
  }
}

/**
 * Turn a shared folder this account owns back into a personal one when nobody else is in it or invited anymore (as the
 * server sees it now), else refuse: its contents move into a new personal folder with its name, then the empty shared manifest is deleted.
 * @param host - the host app.
 * @param data - the shared manifest and the folder's name.
 */
export async function unshareFolder(host: ISharedFolderHost, data: { manifestId: string; name: string }): Promise<UnshareFolderResult> {
  try {
    const { folder, myUserId } = await findSharedFolder(host, data.manifestId);
    if (!folder || !isGroupOwner(folder.group) || hasOtherPeople(folder, myUserId)) {
      return { success: false, vaultUpgradeRequired: false, apiErrorCode: 'SHARED_MANIFEST_IN_USE' };
    }

    // Start from the latest vault, so what other devices added moves along.
    if (!await host.syncVault()) {
      throw new Error('The vault could not be synced');
    }

    // The move is pushed before the shared manifest goes: the server deletes it without checking that it is empty.
    const personalFolder = await host.writeAndPush(async vault => {
      await moveAliases(host, await vault.folders.getLoginEmails(data.manifestId, null), await vault.getPersonalManifestId() ?? '');
      return vault.folders.moveManifestToNewFolder(data.manifestId, data.name);
    });
    const unshared = await host.engine.unshareSharedManifest({ groupId: folder.group.groupId, manifestId: data.manifestId });
    if (!unshared.success) {
      return unshared;
    }
    // The shared manifest is gone at this point; a failed pull is made up for by the next sync.
    await host.syncVault();
    return { success: true, vaultUpgradeRequired: false, personalFolder };
  } catch (error) {
    return failed('[Sharing] Failed to turn a shared folder back into a personal one', error);
  }
}
