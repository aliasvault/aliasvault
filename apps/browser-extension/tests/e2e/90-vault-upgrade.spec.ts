/**
 * Category 90: Vault upgrades from older versions.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { formatDateValue, guessDateFormat } from '@aliasvault/client/utilities/DisplayFormat';
import { FieldTypes, getSystemField } from '@aliasvault/models/vault';
import * as OTPAuth from 'otpauth';

import { test, expect, TestClient, Timeouts } from '../fixtures';
import { getVaultSnapshot } from '../helpers/manifest-v2-api';
import { enableTwoFactor, generateTotpCode, readLegacyVaultFixture, restoreLegacyVault, type LegacyVaultFixture, type LegacyVaultItem } from '../helpers/test-api';

import type { Page } from '@playwright/test';

/**
 * Escape a text for use inside a regular expression.
 */
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The value a field of this type shows: a date in the browser's date format, anything else as stored.
 */
async function shownValue(page: Page, fieldType: string | undefined, value: string): Promise<string> {
  return fieldType === FieldTypes.Date ? formatDateValue(value, { dateFormat: guessDateFormat(await page.evaluate(() => navigator.languages)) }) : value;
}

/**
 * Run the legacy database upgrade from the upgrade page the popup shows after login to a vault from before database version 2.0.0.
 */
async function upgradeLegacyDatabase(client: TestClient): Promise<void> {
  const { popup } = client;
  await expect(popup.getByText('New available version:')).toBeVisible({ timeout: Timeouts.LONG });
  await client.pause();
  await popup.locator('button#upgrade-button').click();
  // A self-hosted server (as every test server is) is asked to confirm first.
  const confirmButton = popup.getByRole('button', { name: 'Continue Upgrade' });
  await expect(confirmButton).toBeVisible();
  await client.pause();
  await confirmButton.click();
}

/**
 * The encryption type and Argon2id settings the server advertises for the account's password.
 */
async function servedDerivation(apiUrl: string, username: string): Promise<{ encryptionType: string; memorySize: number; iterations: number }> {
  const response = await fetch(`${apiUrl}/v2/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
  const body = (await response.json()) as { encryptionType: string; encryptionSettings: string };
  const settings = JSON.parse(body.encryptionSettings) as { MemorySize: number; Iterations: number };
  return { encryptionType: body.encryptionType, memorySize: settings.MemorySize, iterations: settings.Iterations };
}

/**
 * Run the storage format upgrade from the upgrade page the popup shows after login, ending in the unlocked popup.
 */
async function upgradeStorageFormat(client: TestClient): Promise<void> {
  const { popup } = client;
  await expect(popup.getByText('your other AliasVault apps need version')).toBeVisible({ timeout: Timeouts.LONG });
  await client.pause();
  await popup.locator('button#upgrade-button').click();
  // The success screen continues on its own after a countdown.
  const continueButton = popup.locator('button#upgrade-continue-button');
  await popup.locator('button#upgrade-continue-button, #nav-vault').first().waitFor({ state: 'visible', timeout: Timeouts.LONG });
  if (await continueButton.isVisible()) {
    await client.pause();
    if (await continueButton.isVisible()) {
      await continueButton.click();
    }
  }
}

/**
 * Open the details page of a legacy vault item from the vault list, going through its folders.
 */
async function openLegacyItem(client: TestClient, item: LegacyVaultItem): Promise<void> {
  const { popup } = client;
  await client.goToVault();
  for (const folder of item.folderPath) {
    await popup.getByRole('option', { name: new RegExp(`^${escapeRegExp(folder)} \\d+$`) }).click();
    await expect(popup.getByRole('heading', { name: new RegExp(`^${escapeRegExp(folder)} \\(`) })).toBeVisible();
  }
  await popup.getByText(item.name, { exact: true }).first().click();
  await expect(popup.getByRole('heading', { name: item.name, exact: true, level: 1 })).toBeVisible();
}

/**
 * Check that the open details page shows everything the legacy vault holds for the item.
 */
async function expectLegacyItemContent(client: TestClient, item: LegacyVaultItem): Promise<void> {
  const { popup } = client;
  const main = popup.getByRole('main');

  const logo = main.getByRole('img', { name: item.name, exact: true });
  if (item.logoSource) {
    await expect(logo).toHaveAttribute('src', /^data:image\//);
  } else {
    await expect(logo).toHaveCount(0);
  }

  for (const field of item.fields) {
    if (field.key === 'login.url') {
      await expect(main.getByRole('link', { name: field.value, exact: true })).toBeVisible();
    } else if (field.key === 'notes.content') {
      await expect(main.getByText(field.value, { exact: true })).toBeVisible();
    } else {
      await expect(main.locator(`[id="${field.key}"]`)).toHaveValue(await shownValue(popup, getSystemField(field.key)?.FieldType, field.value));
    }
  }

  for (const field of item.customFields) {
    await expect(main.getByText(field.label, { exact: true })).toBeVisible();
    if (field.type === 'TextArea') {
      await expect(main.getByText(field.value, { exact: true })).toBeVisible();
    } else {
      await expect(main.getByLabel(field.label, { exact: true })).toHaveValue(await shownValue(popup, field.type, field.value));
    }
  }

  for (const totpCode of item.totpCodes) {
    // The shown code proves the secret: it is the code of this or (around a period change) the previous or next 30 seconds.
    const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(totpCode.secretKey) });
    const tile = main.getByRole('button', { name: `Copy ${totpCode.name} code`, exact: true });
    await expect(async () => {
      const shown = ((await tile.textContent()) ?? '').replace(totpCode.name, '').replace(/\D/g, '').slice(0, 6);
      expect([-30000, 0, 30000].map(offset => totp.generate({ timestamp: Date.now() + offset }))).toContain(shown);
    }).toPass();
  }

  for (const attachment of item.attachments) {
    const tile = main.getByRole('button', { name: `Download ${attachment.filename}`, exact: true });
    const [download] = await Promise.all([popup.waitForEvent('download'), tile.click()]);
    const bytes = readFileSync(await download.path());
    expect(bytes.length, `size of ${attachment.filename}`).toBe(attachment.size);
    expect(createHash('sha256').update(bytes).digest('hex'), `content of ${attachment.filename}`).toBe(attachment.sha256);
  }

  for (const passkey of item.passkeys) {
    await expect(main.getByText(passkey.rpId, { exact: true })).toBeVisible();
  }

  if (item.passwordHistory) {
    await main.getByRole('button', { name: 'View history' }).click();
    const history = popup.locator('input[id^="history-"]');
    // Newest first, without the newest record when it holds the current password.
    const expectedHistory = [...item.passwordHistory].reverse();
    if (expectedHistory[0] === item.fields.find(field => field.key === 'login.password')?.value) {
      expectedHistory.shift();
    }
    await expect(history).toHaveCount(expectedHistory.length);
    const shown = await history.evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value));
    expect(shown).toEqual(expectedHistory);
    await popup.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(history).toHaveCount(0);
  }

  // What was removed in the old client stays removed.
  for (const removed of [...(item.removed?.customFields ?? []), ...(item.removed?.totpCodes ?? []), ...(item.removed?.attachments ?? [])]) {
    await expect(main.getByText(removed, { exact: true })).toHaveCount(0);
  }
}

/**
 * Check that the unlocked popup shows everything a legacy vault fixture holds: items, folders, trash and settings.
 */
async function expectLegacyVaultContent(client: TestClient, fixture: LegacyVaultFixture): Promise<void> {
  const { popup } = client;
  const content = fixture.expected;
  if (!content) {
    throw new Error('The legacy vault fixture does not list its content.');
  }

  await test.step('the vault list shows the items outside folders only', async () => {
    await client.goToVault();
    for (const name of fixture.expectedItemNames) {
      await expect(popup.getByText(name, { exact: true }).first()).toBeVisible();
    }
    const notListed = [...content.items.filter(item => item.folderPath.length > 0), ...content.trashedItems].map(item => item.name);
    for (const name of [...notListed, ...content.purgedItemNames, ...content.deletedFolderNames]) {
      await expect(popup.getByText(name, { exact: true })).toHaveCount(0);
    }
  });

  for (const item of content.items) {
    await test.step(`item "${item.name}" is complete`, async () => {
      await openLegacyItem(client, item);
      await expectLegacyItemContent(client, item);
    });
  }

  await test.step('the trash holds the trashed items, not the permanently deleted ones', async () => {
    await client.goToVault();
    await popup.getByRole('button', { name: /^Items \(/ }).click();
    await popup.getByRole('button', { name: /^Recently Deleted/ }).click();
    for (const item of content.trashedItems) {
      await expect(popup.getByText(item.name, { exact: true })).toBeVisible();
    }
    for (const name of content.purgedItemNames) {
      await expect(popup.getByText(name, { exact: true })).toHaveCount(0);
    }
  });

  await test.step('the identity generator settings are kept', async () => {
    await popup.evaluate(() => {
      window.location.hash = '#/settings/identity-generator';
    });
    const selects = popup.getByRole('main').locator('select');
    await expect(selects).toHaveCount(3);
    await expect(selects.nth(0)).toHaveValue(content.settings.DefaultIdentityLanguage);
    await expect(selects.nth(1)).toHaveValue(content.settings.DefaultIdentityGender);
    await expect(selects.nth(2)).toHaveValue(content.settings.DefaultIdentityAgeRange);
  });
}

test.describe.serial('90. Vault upgrades', () => {
  const clients: TestClient[] = [];
  let client: TestClient;

  test.afterAll(async () => {
    await Promise.all(clients.map(c => c.cleanup()));
  });

  test('90.1 should upgrade a 0.1.0 vault to the current storage format', async ({ testUser, apiUrl }) => {
    const fixture = readLegacyVaultFixture('0.1.0');
    await restoreLegacyVault(apiUrl, testUser.username, fixture);

    client = await TestClient.create();
    clients.push(client);
    await client.configureApiUrl(apiUrl);
    await client.attemptLogin(testUser.username, fixture.password);
    const { popup } = client;

    await test.step('run the legacy database upgrade', async () => {
      await upgradeLegacyDatabase(client);
    });

    await test.step('run the storage format upgrade', async () => {
      await upgradeStorageFormat(client);
    });

    await test.step('the items of the 0.1.0 vault are there', async () => {
      await client.goToVault();
      for (const name of fixture.expectedItemNames) {
        await expect(popup.getByText(name, { exact: true })).toBeVisible();
      }
      await client.pause();
    });

    await test.step('the server holds the vault in the manifest storage format', async () => {
      const accessToken = testUser.token?.token;
      expect(accessToken, 'the test user was registered with a session').toBeTruthy();
      // The migration push may still be on its way when the vault list shows.
      await expect.poll(async () => {
        return getVaultSnapshot(apiUrl, accessToken ?? '').then((snapshot) => snapshot.storageFormat, (error: Error) => error.message);
      }, { timeout: Timeouts.LONG }).toBe('manifest');
    });
  });

  test('90.2 should keep everything a 0.30.7 vault holds when upgrading it', async ({ testUser, apiUrl }) => {
    test.slow();
    const fixture = readLegacyVaultFixture('0.30.7');
    await restoreLegacyVault(apiUrl, testUser.username, fixture);

    client = await TestClient.create();
    clients.push(client);
    await client.configureApiUrl(apiUrl);
    await client.attemptLogin(testUser.username, fixture.password);

    // A 0.30.7 vault is on database version 2.0.0, so there is no legacy database upgrade to run first.
    await test.step('run the storage format upgrade', async () => {
      await upgradeStorageFormat(client);
    });

    await test.step('the upgraded vault shows what the 0.30.7 clients stored', async () => {
      await expectLegacyVaultContent(client, fixture);
    });

    await test.step('another browser that logs in reads the same vault back from the server', async () => {
      const other = await TestClient.create();
      clients.push(other);
      await other.login(apiUrl, testUser.username, fixture.password);
      await expectLegacyVaultContent(other, fixture);
    });
  });

  test('90.3 should upgrade the key derivation settings of an upgraded vault at the next password login', async ({ testUser, apiUrl }) => {
    test.slow();
    const fixture = readLegacyVaultFixture('0.1.0');
    await restoreLegacyVault(apiUrl, testUser.username, fixture);

    client = await TestClient.create();
    clients.push(client);
    await client.configureApiUrl(apiUrl);
    await client.attemptLogin(testUser.username, fixture.password);

    await test.step('upgrade the 0.1.0 vault, which keeps the settings it was created with', async () => {
      await upgradeLegacyDatabase(client);
      await upgradeStorageFormat(client);
      await client.goToVault();
      expect(await servedDerivation(apiUrl, testUser.username)).toEqual({ encryptionType: 'Argon2Id', memorySize: 19456, iterations: 2 });
    });

    await test.step('a password login in another browser raises the settings to the defaults', async () => {
      const other = await TestClient.create();
      clients.push(other);
      await other.login(apiUrl, testUser.username, fixture.password);
      await expect.poll(() => servedDerivation(apiUrl, testUser.username), { timeout: Timeouts.LONG }).toEqual({ encryptionType: 'Argon2IdHkdf', memorySize: 65536, iterations: 5 });
      await other.goToVault();
      for (const name of fixture.expectedItemNames) {
        await expect(other.popup.getByText(name, { exact: true })).toBeVisible();
      }
    });

    await test.step('the first browser, which still holds the old settings, unlocks with the password', async () => {
      await client.lockVault();
      await client.unlockVault(fixture.password);
      await client.goToVault();
      await expect(client.popup.getByText(fixture.expectedItemNames[0], { exact: true })).toBeVisible();
    });

    await test.step('a third browser logs in under the raised settings', async () => {
      const third = await TestClient.create();
      clients.push(third);
      await third.login(apiUrl, testUser.username, fixture.password);
      await third.goToVault();
      await expect(third.popup.getByText(fixture.expectedItemNames[0], { exact: true })).toBeVisible();
    });
  });

  test('90.4 should upgrade the key derivation settings at a password login with two-factor authentication', async ({ testUser, apiUrl }) => {
    test.slow();
    const fixture = readLegacyVaultFixture('0.1.0');
    await restoreLegacyVault(apiUrl, testUser.username, fixture);

    client = await TestClient.create();
    clients.push(client);
    await client.configureApiUrl(apiUrl);
    await client.attemptLogin(testUser.username, fixture.password);
    await upgradeLegacyDatabase(client);
    await upgradeStorageFormat(client);
    await client.goToVault();
    const totpSecret = await enableTwoFactor(apiUrl, testUser.token!.token);
    expect(await servedDerivation(apiUrl, testUser.username)).toEqual({ encryptionType: 'Argon2Id', memorySize: 19456, iterations: 2 });

    const other = await TestClient.create();
    clients.push(other);
    await other.configureApiUrl(apiUrl);
    await other.attemptLogin(testUser.username, fixture.password);
    await other.popup.locator('input#twoFactorCode').fill(generateTotpCode(totpSecret));
    await other.popup.getByRole('button', { name: 'Verify' }).click();
    await expect.poll(() => servedDerivation(apiUrl, testUser.username), { timeout: Timeouts.LONG }).toEqual({ encryptionType: 'Argon2IdHkdf', memorySize: 65536, iterations: 5 });
    await other.goToVault();
    await expect(other.popup.getByText(fixture.expectedItemNames[0], { exact: true })).toBeVisible();
  });
});
