/**
 * Breaks a test account's server vault on purpose, through the same API a client writes with, so tests can check
 * how the extension reports a vault it cannot open.
 */

import { randomBytes } from 'crypto';

import { getVaultSnapshot, pushManifest, pushManifestBlob, resolveVaultEncryptionKey, type SnapshotManifest } from './manifest-v2-api';

import type { TestUser } from './test-api';

/**
 * Replace the personal manifest with bytes that do not decrypt with the account's vault key.
 */
export async function writeUndecryptableManifest(apiUrl: string, user: TestUser): Promise<void> {
  const token = user.token!.token;
  const { manifestId, revision } = await getManifest(apiUrl, token);
  await pushManifestBlob(apiUrl, token, user.username, manifestId, randomBytes(256).toString('base64'), revision);
}

/**
 * Replace a shared manifest, as one of its members, with bytes that do not decrypt with its key.
 */
export async function writeUndecryptableSharedManifest(apiUrl: string, user: TestUser, manifestId: string): Promise<void> {
  const token = user.token!.token;
  const { revision } = await getManifest(apiUrl, token, manifestId);
  await pushManifestBlob(apiUrl, token, user.username, manifestId, randomBytes(256).toString('base64'), revision);
}

/**
 * Replace the personal manifest with a well-formed one that decrypts, holding a row the client cannot load.
 */
export async function writeManifestWithBrokenRow(apiUrl: string, user: TestUser, table: string, row: Record<string, unknown>): Promise<void> {
  const token = user.token!.token;
  const { manifestId, revision } = await getManifest(apiUrl, token);
  const manifest = { schemaVersion: 1, manifestSalt: randomBytes(32).toString('hex'), canonicalizedAt: new Date().toISOString(), manifestId, tables: { [table]: [row] } };

  const vaultKey = await resolveVaultEncryptionKey(apiUrl, token, user.encryptionKey!);
  await pushManifest(apiUrl, token, user.username, manifestId, manifest, revision, [], vaultKey);
}

/**
 * The entry of one of the account's manifests, by default the personal one, which exists from registration on.
 */
async function getManifest(apiUrl: string, token: string, manifestId?: string): Promise<SnapshotManifest> {
  const snapshot = await getVaultSnapshot(apiUrl, token);
  const wanted = manifestId ?? snapshot.personalManifestId;
  const current = snapshot.manifests?.find((m) => m.manifestId === wanted);
  if (!current) {
    throw new Error('Test account has no such manifest to overwrite.');
  }
  return current;
}
