import type { Folder } from '../database/repositories/FolderRepository';
import type { SharingTranslate } from '../sharing/SharingView';
import type { EmailClaimTransfer } from '../sync/VaultSyncEngine';
import type { Mailbox } from '@aliasvault/models/webapi';

/**
 * What an item shows when its email alias belongs somewhere else than the item's own vault or shared folder.
 */
export type AliasOwnerNotice = {
  /** Where the alias belongs now. */
  notice: string;
  /** The move to the item's vault or shared folder. */
  transfer: EmailClaimTransfer;
  /** The confirmation shown before moving the alias. */
  moveConfirm: string;
};

/**
 * The name of the shared folder a shared manifest is shown as (its root folder carries the manifest id as its id).
 * @param folders - all rendered folders
 * @param manifestId - the shared manifest
 * @param t - the host's translation function
 */
export function sharedFolderName(folders: Pick<Folder, 'Id' | 'ManifestId' | 'Name'>[], manifestId: string, t: SharingTranslate): string {
  const id = manifestId.toLowerCase();
  return folders.find(f => f.Id.toLowerCase() === id && f.ManifestId.toLowerCase() === id)?.Name ?? t('sharing.sharedFolder');
}

/**
 * The notice for an item in `itemManifestId` whose alias is owned elsewhere, or null when it is owned by the item's own manifest.
 * @param email - the alias address
 * @param mailbox - the mailbox response of the alias
 * @param itemManifestId - the manifest of the item showing the alias
 * @param personalManifestId - the user's personal manifest
 * @param folders - all rendered folders, to name shared folders
 * @param t - the host's translation function
 */
export function aliasOwnerNotice(
  email: string,
  mailbox: Pick<Mailbox, 'ownerManifestId'>,
  itemManifestId: string,
  personalManifestId: string | null,
  folders: Pick<Folder, 'Id' | 'ManifestId' | 'Name'>[],
  t: SharingTranslate
): AliasOwnerNotice | null {
  const owner = mailbox.ownerManifestId;
  if (!owner || owner.toLowerCase() === itemManifestId.toLowerCase()) {
    return null;
  }

  /**
   * Whether the manifest is the user's personal one.
   */
  const isPersonal = (manifestId: string): boolean => manifestId.toLowerCase() === personalManifestId?.toLowerCase();
  return {
    notice: isPersonal(owner) ? t('sharing.aliasOwner.inPersonalVault') : t('sharing.aliasOwner.inSharedFolder', { folder: sharedFolderName(folders, owner, t) }),
    transfer: { manifestId: itemManifestId, aliases: [{ address: email, sourceManifestId: owner }] },
    moveConfirm: isPersonal(itemManifestId) ? t('sharing.aliasOwner.moveToPersonalVaultConfirm', { email }) : t('sharing.aliasOwner.moveToSharedFolderConfirm', { email, folder: sharedFolderName(folders, itemManifestId, t) }),
  };
}
