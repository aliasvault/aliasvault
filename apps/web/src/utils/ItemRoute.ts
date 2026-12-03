import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { FolderRef } from '@aliasvault/client/database/repositories/FolderRepository';
import type { ItemType } from '@aliasvault/models/vault';

/**
 * The route of an item.
 * @param item - The item, named by its manifest and id
 * @param edit - True for the edit page instead of the details page
 * @returns The route path
 */
export function itemRoute(item: ItemRef, edit: boolean = false): string {
  return `/items/${encodeURIComponent(item.ManifestId)}/${encodeURIComponent(item.Id)}${edit ? '/edit' : ''}`;
}

/**
 * The route of a folder's item list.
 * @param folder - The folder, named by its manifest and id
 * @returns The route path
 */
export function folderRoute(folder: FolderRef): string {
  return `/items/folder/${encodeURIComponent(folder.ManifestId)}/${encodeURIComponent(folder.Id)}`;
}

/**
 * The folder whose item list a path shows, or null.
 * @param pathname - The location path
 * @returns The folder, or null
 */
export function folderFromPath(pathname: string): FolderRef | null {
  const match = /^\/items\/folder\/([^/]+)\/([^/]+)/.exec(pathname);
  return match ? { ManifestId: decodeURIComponent(match[1]), Id: decodeURIComponent(match[2]) } : null;
}

/**
 * The route of the create page for a type; the new item lands in the folder.
 * @param type - The item type
 * @param folder - The folder for the new item, or null
 * @param values - Initial name and URL
 * @returns The route path
 */
export function createItemRoute(type: ItemType, folder: FolderRef | null, values: { name?: string; url?: string } = {}): string {
  const params = new URLSearchParams();
  params.set('type', type);
  if (values.name) {
    params.set('name', values.name);
  }
  if (values.url) {
    params.set('url', values.url);
  }
  if (folder) {
    params.set('folderId', folder.Id);
    params.set('folderManifestId', folder.ManifestId);
  }
  return `/items/create?${params.toString()}`;
}
