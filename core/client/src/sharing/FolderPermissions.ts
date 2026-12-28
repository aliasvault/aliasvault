import { multiManifestRendering } from './MultiManifestRendering';
import { holdsManifestKey, isGroupOwner, type SharedFolder } from './SharingView';

import type { Folder } from '../database/repositories/FolderRepository';

/**
 * What the viewer can do with a folder.
 */
export type FolderPermissions = {
  /** Whether the folder is a shared manifest, which is renamed and deleted on the server instead of as a stored folder. */
  isVirtual: boolean;
  /** The shared folder behind a virtual folder, or null while the sharing overview has not loaded. */
  shared: SharedFolder | null;
  canShare: boolean;
  canEdit: boolean;
  canDelete: boolean;
};

/**
 * What the viewer can do with a folder: a shared folder takes its owner and a reachable server to change, a personal one can be shared when it is top-level.
 * @param folder - the folder.
 * @param sharing - the sharing overview as the client holds it.
 */
export function folderPermissions(folder: Pick<Folder, 'Id' | 'ManifestId' | 'ParentFolderId'>, sharing: { isEnabled: boolean; isUnreachable: boolean; myUserId: string; folders: SharedFolder[] }): FolderPermissions {
  if (!multiManifestRendering.isVirtualFolder(folder)) {
    return { isVirtual: false, shared: null, canShare: sharing.isEnabled && !folder.ParentFolderId, canEdit: true, canDelete: true };
  }
  const shared = sharing.folders.find(candidate => candidate.manifest.manifestId.toLowerCase() === folder.ManifestId.toLowerCase()) ?? null;
  const canManage = !sharing.isUnreachable && shared !== null && isGroupOwner(shared.group);
  return { isVirtual: true, shared, canShare: sharing.isEnabled, canEdit: canManage && holdsManifestKey(shared.manifest, sharing.myUserId), canDelete: canManage };
}
