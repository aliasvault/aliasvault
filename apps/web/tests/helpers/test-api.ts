/**
 * Direct API calls used by the E2E suite outside the browser.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { WebApiService } from '@aliasvault/client/api/WebApiService';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { SrpLoginService } from '@aliasvault/client/auth/SrpLoginService';

import './client-platform';

/**
 * Fixed test password, so a developer can log in to a test account by hand during a paused run.
 */
export const TEST_PASSWORD = 'TestPass_e2e_dev!';

/**
 * A random, unused test username.
 */
export function generateTestUsername(): string {
  const randomPart = Math.random().toString(36).substring(2, 12);
  return `test_${randomPart}@example.tld`;
}

/**
 * An account registered via the API, with the session and key a test needs to reach its vault directly.
 */
export type TestUser = {
  username: string;
  password: string;
  token: string;
  vaultEncryptionKey: string;
};

/**
 * Register an account via the API, skipping the setup wizard. The first login writes its empty vault.
 * @param apiUrl - the API root URL
 * @param username - the username to register, a random one by default
 */
export async function createTestUser(apiUrl: string, username = generateTestUsername()): Promise<TestUser> {
  const baseUrl = WebApiService.versionedBaseUrl(apiUrl);
  const api = {
    /**
     * Send an auth request straight to the API.
     */
    rawFetch: (endpoint: string, options?: RequestInit): Promise<Response> => fetch(`${baseUrl}${endpoint}`, options),
  };
  const { token, keys } = await new SrpLoginService(api).register(username, TEST_PASSWORD);
  return { username, password: TEST_PASSWORD, token: token.token, vaultEncryptionKey: keys.vaultEncryptionKey };
}

/**
 * Register an account whose server key chain is damaged: the password opens the account key, but the vault
 * encryption key stored under it does not decrypt.
 */
export async function createTestUserWithDamagedKeyChain(apiUrl: string): Promise<{ username: string; password: string }> {
  const username = generateTestUsername();
  const prepared = await SrpAuthService.prepareRegistration(username, TEST_PASSWORD);
  const encryptedVek = Buffer.from(prepared.request.encryptedVek, 'base64');
  encryptedVek[encryptedVek.length - 1] ^= 0xff;
  const request = { ...prepared.request, encryptedVek: encryptedVek.toString('base64') };

  const response = await fetch(`${WebApiService.versionedBaseUrl(apiUrl)}Auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    throw new Error(`Register failed with status ${response.status}: ${await response.text()}`);
  }
  return { username, password: TEST_PASSWORD };
}

/**
 * Whether the API answers; the status endpoint returns 401 without a session, which still means it is up.
 */
export async function isApiAvailable(apiUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${apiUrl}/v2/status`);
    return response.status === 401 || response.ok;
  } catch {
    return false;
  }
}

/**
 * Request header with which the API (DEBUG build in Development) handles that request as if public registration is disabled.
 */
export const TEST_DISABLE_PUBLIC_REGISTRATION_HEADER = 'X-AliasVault-Test-Disable-Public-Registration';

/**
 * Request header with which the API (Development) applies the per-IP login limit to that request, with the value as the limit.
 */
export const TEST_LOGIN_RATE_LIMIT_HEADER = 'X-AliasVault-Test-Login-Rate-Limit';

/**
 * Request header that gives an opted-in login request its own count, so other tests and retries never share it.
 */
export const TEST_LOGIN_RATE_LIMIT_BUCKET_HEADER = 'X-AliasVault-Test-Login-Rate-Limit-Bucket';

/**
 * Create a registration invite via the DEBUG-only test controller, as the admin panel would.
 * @returns The invite code
 */
export async function createRegistrationInvite(apiUrl: string, maxUses = 1): Promise<string> {
  const url = `${apiUrl}/v2/test/registration-invites?maxUses=${maxUses}`;
  const response = await fetch(url, { method: 'POST' });
  if (!response.ok) {
    throw new Error(`Failed to create a registration invite via ${url} (status ${response.status}). The test controller only exists in DEBUG builds running with ASPNETCORE_ENVIRONMENT=Development.`);
  }
  return ((await response.json()) as { code: string }).code;
}

/**
 * Set a server setting via the DEBUG-only test controller.
 */
export async function setServerSetting(apiUrl: string, key: string, value: string): Promise<void> {
  const url = `${apiUrl}/v2/test/server-settings`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, value }),
  });

  if (!response.ok) {
    throw new Error(`Failed to set server setting "${key}" via ${url} (status ${response.status}). The test controller only exists in DEBUG builds running with ASPNETCORE_ENVIRONMENT=Development.`);
  }
}

/**
 * One item a legacy vault fixture holds, as read from its decrypted SQLite when the fixture was made.
 */
export type LegacyVaultItem = {
  name: string;
  type: string;
  folderPath: string[];
  logoSource: string | null;
  fields: { key: string; value: string }[];
  customFields: { label: string; type: string; value: string }[];
  totpCodes: { name: string; secretKey: string }[];
  attachments: { filename: string; size: number; sha256: string }[];
  passkeys: { rpId: string; displayName: string }[];
  passwordHistory?: string[];
  removed?: { customFields?: string[]; totpCodes?: string[]; attachments?: string[] };
};

/**
 * Everything a legacy vault fixture holds; fixtures without it only list their item names.
 */
export type LegacyVaultContent = {
  items: LegacyVaultItem[];
  trashedItems: LegacyVaultItem[];
  purgedItemNames: string[];
  deletedFolderNames: string[];
  settings: Record<string, string>;
  rowCounts: Record<string, number>;
};

/**
 * A vault written by an old client, with the login material of that time (core/_tools/test-fixtures/legacy-vaults).
 */
export type LegacyVaultFixture = {
  password: string;
  expectedItemNames: string[];
  expected?: LegacyVaultContent;
  vault: Record<string, unknown>;
};

/**
 * Read a legacy vault fixture by its file name in core/_tools/test-fixtures/legacy-vaults: the app version whose data model the vault has, e.g. "0.1.0" or "0.30.7".
 */
export function readLegacyVaultFixture(version: string): LegacyVaultFixture {
  const fixturePath = path.resolve(import.meta.dirname, '..', '..', '..', '..', 'core', '_tools', 'test-fixtures', 'legacy-vaults', `${version}.json`);
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as LegacyVaultFixture;
}

/**
 * Turn an account into one that predates the unlock-key model and holds the given legacy vault, via the DEBUG-only
 * test controller. Afterwards the account logs in with the fixture's password.
 */
export async function restoreLegacyVault(apiUrl: string, username: string, fixture: LegacyVaultFixture): Promise<void> {
  const url = `${apiUrl}/v2/test/legacy-vault/by-username/${encodeURIComponent(username)}`;
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fixture.vault) });
  if (!response.ok) {
    throw new Error(`Restoring the legacy vault via ${url} failed with status ${response.status}: ${await response.text()}`);
  }
}

/**
 * Call a TwoFactorAuth endpoint directly with the given access token.
 */
export async function postTwoFactorAuth(apiUrl: string, token: string, action: 'enable' | 'verify' | 'disable', code?: string): Promise<Response> {
  return fetch(`${WebApiService.versionedBaseUrl(apiUrl)}TwoFactorAuth/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: code === undefined ? undefined : JSON.stringify({ code }),
  });
}

/**
 * Turn a capability on or off, or set a limit, for one account via the DEBUG-only test controller. The per-account rule overrides any global rule in the
 * database, and the API drops its capability cache so it applies on the next request.
 */
export async function setCapability(apiUrl: string, username: string, key: string, value: boolean | number): Promise<void> {
  const url = `${apiUrl}/v2/test/capabilities/by-username/${encodeURIComponent(username)}`;
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value: String(value) }) });
  if (!response.ok) {
    throw new Error(`Setting capability "${key}" to ${value} via ${url} failed with status ${response.status}: ${await response.text()}`);
  }
}

/**
 * Set the most aliases an account may have, shared folders it owns included.
 */
export async function setAliasLimit(apiUrl: string, username: string, maxCount: number): Promise<void> {
  const url = `${apiUrl}/v2/test/alias-limit/by-username/${encodeURIComponent(username)}?maxCount=${maxCount}`;
  const response = await fetch(url, { method: 'POST' });
  if (!response.ok) {
    throw new Error(`Setting the alias limit via ${url} failed with status ${response.status}: ${await response.text()}`);
  }
}

/**
 * An account's key generations, primary public keys and session count: what a key rotation changes.
 */
export type KeyState = {
  accountKeyVersion: number;
  srpSalt: string;
  manifestKeyVersion: number;
  manifestRevision: number;
  personalVekVersions: number[];
  accountPublicKey: string;
  signingPublicKey: string;
  deliveryPublicKey: string | null;
  activeSessions: number;
};

/**
 * Read an account's key state via the DEBUG-only test controller.
 */
export async function getKeyState(apiUrl: string, username: string): Promise<KeyState> {
  const url = `${apiUrl}/v2/test/key-state/by-username/${encodeURIComponent(username)}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Reading the key state via ${url} failed with status ${response.status}: ${await response.text()}`);
  }
  return (await response.json()) as KeyState;
}

/**
 * The JSON header of the binary GET /v2/vault snapshot (the manifest and bucket ciphertexts follow it).
 */
export async function getVaultSnapshotHeader<T>(apiUrl: string, token: string): Promise<T> {
  const response = await fetch(`${apiUrl}/v2/vault`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/octet-stream' } });
  if (!response.ok) {
    throw new Error(`GET /v2/vault failed with status ${response.status}: ${await response.text()}`);
  }
  const body = new Uint8Array(await response.arrayBuffer());
  const headerLength = new DataView(body.buffer, body.byteOffset).getUint32(0);
  return JSON.parse(new TextDecoder().decode(body.subarray(4, 4 + headerLength))) as T;
}
