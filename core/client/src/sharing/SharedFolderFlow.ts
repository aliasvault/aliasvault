import { apiErrorCodeOf } from '../api/errors/ApiRequestError';
import { isExpectedFailure } from '../api/errors/ExpectedFailure';
import { logDefect, logExpected } from '../utilities/Diagnostics';

import { hasOtherPeople, isGroupOwner, sharingView, type SharedFolder } from './SharingView';

import type { IDatabaseClient } from '../database/BaseRepository';
import type { FolderRef, FolderRepository } from '../database/repositories/FolderRepository';
import type { EngineOperationResultBase, SharedManifestResult, VaultSync } from '../sync/VaultSync';
import type { LeavingEmail } from '../sync/VaultSyncEngine';

/** The vault client's folder moves between manifests. */
export type FolderMoves = Pick<IDatabaseClient, 'getPersonalManifestId'> & { folders: Pick<FolderRepository, 'getLoginEmails' | 'hasContents' | 'moveContentsToManifest' | 'moveManifestToNewFolder'> };

/**
 * What turning a folder into a shared one and back needs from the host app.
 */
export interface ISharedFolderHost {
  /** The sync engine's sharing operations. */
  engine: Pick<VaultSync, 'createSharedManifest' | 'getSharingOverview' | 'transferEmailClaim'>;

  /** Sync with the server; false when it failed. */
  syncVault(): Promise<boolean>;

  /** Run one change on the latest local vault, store it and push it. Must throw unless the change reached the server. */
  writeAndPush<T>(change: (vault: FolderMoves) => Promise<T>): Promise<T>;
}

/** Result of sharing a personal folder: the shared folder it became. */
export type ShareFolderResult = EngineOperationResultBase & { folder?: SharedFolder };

/** Result of moving a shared folder's contents out: the personal folder they are in now. */
export type MoveToPersonalResult = EngineOperationResultBase & { personalFolder?: FolderRef };

/** The aliases could not move, so nothing did. */
class AliasesRefusedError extends Error {
  /**
   * Create the error.
   * @param result - what the engine reported.
   */
  public constructor(public readonly result: EngineOperationResultBase) {
    super('The email aliases could not be moved');
  }
}

/**
 * Let the aliases among the emails go along to another manifest in the vault write that moves their items.
 * @param host - the host app.
 * @param aliases - the emails that leave.
 * @param manifestId - the manifest they move to.
 */
async function moveAliases(host: ISharedFolderHost, aliases: LeavingEmail[], manifestId: string): Promise<void> {
  const result = await host.engine.transferEmailClaim({ manifestId, aliases, withItems: true });
  if (!result.success) {
    throw new AliasesRefusedError(result);
  }
}

/**
 * Report a step that threw, keeping the API error code the server refused with.
 * @param message - what failed.
 * @param error - what the step threw.
 */
function failed(message: string, error: unknown): EngineOperationResultBase {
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

/** The shared manifests created for a folder whose contents did not move yet, by folder; trying again uses the same one. */
const startedShares = new Map<string, string>();

/** The personal folders the contents of a shared manifest moved to while the manifest itself is not deleted yet, by manifest. */
const movedOut = new Map<string, FolderRef>();

/**
 * Create the shared manifest a personal folder moves into, or find the one an earlier attempt left empty.
 * @param host - the host app.
 * @param data - the personal folder and its name.
 */
async function startShare(host: ISharedFolderHost, data: { folder: FolderRef; name: string }): Promise<SharedManifestResult> {
  const key = `${data.folder.Id}/${data.name}`;
  const started = startedShares.get(key);
  if (started && (await findSharedFolder(host, started)).folder) {
    return { success: true, vaultUpgradeRequired: false, manifestId: started };
  }
  const created = await host.engine.createSharedManifest({ name: data.name });
  if (created.success && created.manifestId) {
    startedShares.set(key, created.manifestId.toLowerCase());
  }
  return created;
}

/**
 * Turn a personal folder into a shared folder: a shared manifest is created with the folder's name, the folder's
 * contents move into it with their email aliases and the personal folder is deleted. When the contents cannot move, the empty
 * shared folder stays: deleting it takes the master password.
 * @param host - the host app.
 * @param data - the personal folder and its name.
 */
export async function shareFolder(host: ISharedFolderHost, data: { folder: FolderRef; name: string }): Promise<ShareFolderResult> {
  try {
    const created = await startShare(host, data);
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
      // A push can reach the server and still be reported as failed, so the latest vault tells whether the contents moved.
      if (!await host.syncVault() || !await host.writeAndPush(vault => vault.folders.hasContents(manifestId))) {
        throw error;
      }
    }
    const { folder } = await findSharedFolder(host, manifestId);
    return { success: folder !== undefined, vaultUpgradeRequired: false, folder };
  } catch (error) {
    return failed('[Sharing] Failed to share a folder', error);
  }
}

/**
 * Move the contents of a shared folder this account owns into a new personal folder with its name, the first half of turning
 * sharing off. Refused while anybody else is in it or invited (as the server sees it now). The host then deletes the empty shared folder, which takes the master password.
 * @param host - the host app.
 * @param data - the shared manifest and the folder's name.
 */
export async function moveToPersonalFolder(host: ISharedFolderHost, data: { manifestId: string; name: string }): Promise<MoveToPersonalResult> {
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
      const moved = movedOut.get(data.manifestId);
      if (moved && !await vault.folders.hasContents(data.manifestId)) {
        return moved;
      }
      await moveAliases(host, await vault.folders.getLoginEmails(data.manifestId, null), await vault.getPersonalManifestId() ?? '');
      return vault.folders.moveManifestToNewFolder(data.manifestId, data.name);
    });
    movedOut.set(data.manifestId, personalFolder);
    return { success: true, vaultUpgradeRequired: false, personalFolder };
  } catch (error) {
    return failed('[Sharing] Failed to move a shared folder back to the personal vault', error);
  }
}
