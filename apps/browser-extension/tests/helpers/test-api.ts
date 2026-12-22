/**
 * Test API utilities for E2E tests.
 *
 * This module provides utilities for interacting with the AliasVault API during E2E tests.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { WebApiService } from '@aliasvault/client/api/WebApiService';
import { SrpLoginService } from '@aliasvault/client/auth/SrpLoginService';
import { base64ToBytes } from '@aliasvault/client/utilities/Base64';
import * as OTPAuth from 'otpauth';

import './client-platform';

import type { TokenModel } from '@aliasvault/models/webapi';

/**
 * Test user credentials.
 */
export type TestUser = {
  username: string;
  password: string;
  token?: TokenModel;
  /** TOTP secret if 2FA is enabled */
  totpSecret?: string;
  /** The Argon2Id unlock key, for tests that walk the account key chain API-side. */
  encryptionKey?: Uint8Array;
};

/**
 * Generates a random test username.
 */
export function generateTestUsername(): string {
  const randomPart = Math.random().toString(36).substring(2, 12);
  return `test_${randomPart}@example.tld`;
}

/**
 * Fixed test password so a developer can manually log in to a test user
 * during a paused/inspected e2e run.
 */
export const TEST_PASSWORD = 'TestPass_e2e_dev!';

/**
 * Returns the deterministic test password.
 */
export function generateTestPassword(): string {
  return TEST_PASSWORD;
}

/**
 * Registers a new test user via the API. The client's first login writes the first revision of their vault.
 *
 * @param apiBaseUrl - The base URL of the API (e.g., 'http://localhost:5100')
 * @param username - The username for the new account
 * @param password - The password for the new account
 * @returns The token model and the unlock key on success
 * @throws Error if registration fails
 */
export async function registerTestUser(
  apiBaseUrl: string,
  username: string,
  password: string
): Promise<{ tokenModel: TokenModel; encryptionKey: Uint8Array }> {
  const baseUrl = WebApiService.versionedBaseUrl(apiBaseUrl);
  const auth = new SrpLoginService({ rawFetch: (endpoint, options) => fetch(`${baseUrl}${endpoint}`, options) });
  const { token, unlockKey } = await auth.register(username, password);

  return { tokenModel: token, encryptionKey: base64ToBytes(unlockKey) };
}

/**
 * Creates a test user with random credentials.
 *
 * @param apiBaseUrl - The base URL of the API
 * @returns A TestUser object with credentials and token
 */
export async function createTestUser(apiBaseUrl: string): Promise<TestUser> {
  const username = generateTestUsername();
  const password = generateTestPassword();

  const { tokenModel, encryptionKey } = await registerTestUser(apiBaseUrl, username, password);

  return {
    username,
    password,
    token: tokenModel,
    encryptionKey,
  };
}

/**
 * Checks if the API is available.
 *
 * @param apiBaseUrl - The base URL of the API
 * @returns True if the API is reachable
 */
export async function isApiAvailable(apiBaseUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v2/status`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });
    // The status endpoint returns 401 when not authenticated, but that means the API is running
    return response.status === 401 || response.ok;
  } catch {
    return false;
  }
}

/**
 * Enables two-factor authentication for a user.
 *
 * @param apiBaseUrl - The base URL of the API
 * @param token - The authentication token
 * @returns The TOTP secret that can be used to generate codes
 */
export async function enableTwoFactor(apiBaseUrl: string, token: string): Promise<string> {
  const baseUrl = apiBaseUrl.replace(/\/$/, '') + '/v2/';

  // Step 1: Enable 2FA to get the secret
  const enableResponse = await fetch(`${baseUrl}TwoFactorAuth/enable`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  if (!enableResponse.ok) {
    const errorText = await enableResponse.text();
    throw new Error(`Failed to enable 2FA: ${enableResponse.status} ${errorText}`);
  }

  const responseJson = await enableResponse.json();
  // Handle both PascalCase (C#) and camelCase (serialization might vary)
  const secret = responseJson.Secret || responseJson.secret;
  if (!secret) {
    throw new Error(`2FA enable response missing secret. Got: ${JSON.stringify(responseJson)}`);
  }

  // Step 2: Generate a TOTP code and verify it to complete 2FA setup
  const totp = new OTPAuth.TOTP({
    secret: secret,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  });
  const code = totp.generate();

  const verifyResponse = await fetch(`${baseUrl}TwoFactorAuth/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ code }),
  });

  if (!verifyResponse.ok) {
    const errorText = await verifyResponse.text();
    throw new Error(`Failed to verify 2FA: ${verifyResponse.status} ${errorText}`);
  }

  return secret;
}

/**
 * Generates a TOTP code from a secret.
 * Uses the same otpauth library as the browser extension.
 *
 * @param secret - The TOTP secret
 * @returns A 6-digit TOTP code
 */
export function generateTotpCode(secret: string): string {
  const totp = new OTPAuth.TOTP({
    secret: secret,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  });
  return totp.generate();
}

/**
 * Creates a test user with 2FA enabled.
 *
 * @param apiBaseUrl - The base URL of the API
 * @returns A TestUser object with credentials, token, and TOTP secret
 */
export async function createTestUserWith2FA(apiBaseUrl: string): Promise<TestUser> {
  const username = generateTestUsername();
  const password = generateTestPassword();

  const { tokenModel, encryptionKey } = await registerTestUser(apiBaseUrl, username, password);

  // Enable 2FA for the user
  const totpSecret = await enableTwoFactor(apiBaseUrl, tokenModel.token);

  return {
    username,
    password,
    token: tokenModel,
    totpSecret,
    encryptionKey,
  };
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
 *
 * @param version - The file name of the fixture, without its extension
 * @returns The fixture
 */
export function readLegacyVaultFixture(version: string): LegacyVaultFixture {
  const helpersDir = path.dirname(fileURLToPath(import.meta.url));
  const fixturePath = path.resolve(helpersDir, '../../../../core/_tools/test-fixtures/legacy-vaults', `${version}.json`);
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as LegacyVaultFixture;
}

/**
 * Turn an account into one that predates the unlock-key model and holds the given legacy vault, via the DEBUG-only
 * test controller. Afterwards the account logs in with the fixture's password.
 *
 * @param apiBaseUrl - The base URL of the API
 * @param username - The account to change
 * @param fixture - The legacy vault to put on it
 */
export async function restoreLegacyVault(apiBaseUrl: string, username: string, fixture: LegacyVaultFixture): Promise<void> {
  const url = `${apiBaseUrl.replace(/\/$/, '')}/v2/test/legacy-vault/by-username/${encodeURIComponent(username)}`;
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fixture.vault) });
  if (!response.ok) {
    throw new Error(`Restoring the legacy vault via ${url} failed with status ${response.status}: ${await response.text()}`);
  }
}

/**
 * Turn a capability on or off for one account via the DEBUG-only test controller.
 *
 * @param apiBaseUrl - The base URL of the API
 * @param username - The account
 * @param key - The capability key
 * @param enabled - Whether the account has the capability
 */
export async function setCapability(apiBaseUrl: string, username: string, key: string, enabled: boolean): Promise<void> {
  const url = `${apiBaseUrl}/v2/test/capabilities/by-username/${encodeURIComponent(username)}`;
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value: String(enabled) }) });
  if (!response.ok) {
    throw new Error(`Setting capability "${key}" to ${enabled} via ${url} failed with status ${response.status}: ${await response.text()}`);
  }
}
