import { apiErrorCodeOf } from '../api/errors/ApiRequestError';
import { isExpectedFailure } from '../api/errors/ExpectedFailure';
import { logDefect, logExpected } from '../utilities/Diagnostics';

import { SharingService, type SharingApi } from './SharingService';
import { hasOtherPeople, isGroupOwner, sharingView, type SharedFolder } from './SharingView';

import type { FolderRef, FolderRepository } from '../database/repositories/FolderRepository';
import type { SharingResultBase, VaultSync } from '../sync/VaultSync';

/** The vault client's folder moves between manifests. */
export type FolderMoves = { folders: Pick<FolderRepository, 'moveContentsToManifest' | 'moveManifestToNewFolder'> };

/**
 * What turning a folder into a shared one and back needs from the host app.
 */
export interface ISharedFolderHost {
  /** The sync engine's sharing operations. */
  engine: Pick<VaultSync, 'createSharedManifest' | 'getSharingOverview'>;

  /** The API client. */
  webApi: SharingApi;

  /** Sync with the server; false when it failed. */
  syncVault(): Promise<boolean>;

  /** Run one change on the latest local vault, store it and push it. Must throw unless the change reached the server. */
  writeAndPush<T>(change: (vault: FolderMoves) => Promise<T>): Promise<T>;
}

/** Result of sharing a personal folder: the shared folder it became. */
export type ShareFolderResult = SharingResultBase & { folder?: SharedFolder };

/** Result of unsharing a shared folder: the personal folder it became, absent when other people are still in it. */
export type UnshareFolderResult = SharingResultBase & { personalFolder?: FolderRef };

/**
 * Report a step that threw, keeping the API error code the server refused with.
 * @param message - what failed.
 * @param error - what the step threw.
 */
function failed(message: string, error: unknown): SharingResultBase {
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
 * contents move into it and the personal folder is deleted.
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
    await host.writeAndPush(vault => vault.folders.moveContentsToManifest(data.folder, manifestId));
    const { folder } = await findSharedFolder(host, manifestId);
    return { success: folder !== undefined, vaultUpgradeRequired: false, folder };
  } catch (error) {
    return failed('[Sharing] Failed to share a folder', error);
  }
}

/**
 * Turn a shared folder this account owns back into a personal one when nobody else is in it or invited anymore (as the
 * server sees it now): its contents move into a new personal folder with its name, then the empty shared manifest is deleted.
 * @param host - the host app.
 * @param data - the shared manifest and the folder's name.
 */
export async function unshareFolder(host: ISharedFolderHost, data: { manifestId: string; name: string }): Promise<UnshareFolderResult> {
  try {
    const { folder, myUserId } = await findSharedFolder(host, data.manifestId);
    if (!folder || !isGroupOwner(folder.group) || hasOtherPeople(folder, myUserId)) {
      return { success: true, vaultUpgradeRequired: false };
    }

    // Start from the latest vault, so what other devices added moves along.
    if (!await host.syncVault()) {
      throw new Error('The vault could not be synced');
    }

    // The move is pushed before the shared manifest goes: the server deletes it without checking that it is empty.
    const personalFolder = await host.writeAndPush(vault => vault.folders.moveManifestToNewFolder(data.manifestId, data.name));
    await SharingService.unshareSharedManifest(host.webApi, folder.group.groupId, data.manifestId);
    // The shared manifest is gone at this point; a failed pull is made up for by the next sync.
    await host.syncVault();
    return { success: true, vaultUpgradeRequired: false, personalFolder };
  } catch (error) {
    return failed('[Sharing] Failed to turn a shared folder back into a personal one', error);
  }
}
