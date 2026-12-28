import type { GetLocalManifestMetadataOutput } from '../sync/VaultSyncEngine';

/**
 * What an account may do with a shared manifest beyond reading and changing its contents (the server's `ManifestPermission`).
 */
export type ManifestPermission = 'administer' | 'export';

/**
 * Return all manifests that user has access to and has a permission granted for.
 * @param metadata - what the sync engine reports
 * @param permission - the permission
 * @returns The manifest ids
 */
export function manifestIdsWithPermission(metadata: GetLocalManifestMetadataOutput, permission: ManifestPermission): string[] {
  return Object.keys(metadata.manifests).filter(manifestId => metadata.manifests[manifestId].permissions.includes(permission));
}
