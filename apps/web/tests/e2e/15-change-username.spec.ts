/**
 * Category 15: Username change (requires API)
 */
import { WebApiService } from '@aliasvault/client/api/WebApiService';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { SrpLoginService } from '@aliasvault/client/auth/SrpLoginService';

import { test, expect } from '../fixtures';
import { createTestUser, generateTestUsername, getKeyState } from '../helpers/test-api';

test.describe('15. Username change', () => {
  test('15.1 should change the username in two steps and keep using the vault under the new one', async ({ app, apiUrl, testUser }) => {
    const newUsername = generateTestUsername();
    await app.login(testUser.username, testUser.password);
    await app.openSettingsPage('Change Username');
    await expect(app.page).toHaveURL(/\/settings\/security\/change-username$/);
    await expect(app.page.locator('#currentUsername')).toHaveText(testUser.username);
    const changeButton = app.page.getByRole('button', { name: 'Change Username', exact: true });

    await test.step('step 1 takes a username the server accepts', async () => {
      await expect(app.page.locator('#newUsername')).toBeFocused();
      await app.page.locator('#newUsername').fill(newUsername.toUpperCase());
      await expect(app.page.locator('#newUsernameStatus')).toHaveText('Username is available.');
      await app.page.getByRole('button', { name: 'Continue', exact: true }).click();
    });

    await test.step('step 2 shows the change and needs the acknowledgement and the password', async () => {
      await expect(app.page.locator('#usernameChangeSummary')).toContainText(newUsername);
      await expect(changeButton).toBeDisabled();
      await app.page.locator('#acknowledgeUsernameChange').check();
      await expect(changeButton).toBeDisabled();
      await app.page.locator('#password').fill('typed-before-editing');
      await expect(changeButton).toBeEnabled();
    });

    await test.step('edit returns to the username field, keeping the username but not the password', async () => {
      await app.page.getByRole('button', { name: 'Edit', exact: true }).click();
      await expect(app.page.locator('#newUsername')).toHaveValue(newUsername.toUpperCase());
      await expect(app.page.locator('#newUsernameStatus')).toHaveText('Username is available.');
      await app.page.getByRole('button', { name: 'Continue', exact: true }).click();
      await expect(app.page.locator('#password')).toHaveValue('');
      await expect(app.page.locator('#acknowledgeUsernameChange')).not.toBeChecked();
    });

    await test.step('step 2 keeps the username when the password is wrong', async () => {
      await app.page.locator('#acknowledgeUsernameChange').check();
      await app.page.locator('#password').fill('wrong-password');
      await changeButton.click();
      await expect(app.page.getByText('The provided password does not match your current password.')).toBeVisible();
      await expect(app.page.locator('#usernameChangeSummary')).toContainText(newUsername);
    });

    await test.step('step 2 changes the username with the master password', async () => {
      await app.page.locator('#password').fill(testUser.password);
      await changeButton.click();
      await expect(app.page.getByText(`Your username has been changed to ${newUsername}.`)).toBeVisible();
      await expect(app.page).toHaveURL(/\/settings$/);
    });

    await test.step('a vault write after the change reaches the server', async () => {
      const before = await getKeyState(apiUrl, newUsername);
      await app.openVault();
      await app.createItem('After username change');
      expect((await getKeyState(apiUrl, newUsername)).manifestRevision).toBeGreaterThan(before.manifestRevision);
    });

    await test.step('the new username logs in', async () => {
      await app.logout();
      await app.login(newUsername, testUser.password);
      await app.expectVaultOpen(newUsername);
      await expect(app.page.getByText('After username change', { exact: true })).toBeVisible();
    });
  });

  test('15.2 should check a new username once typing pauses and not ask twice for the same name', async ({ app, apiUrl, testUser }) => {
    const { page } = app;
    const validateUrl = /\/change-username\/validate$/;
    const freeUsername = generateTestUsername();
    const otherAccount = await createTestUser(apiUrl);
    await page.clock.install();
    await app.login(testUser.username, testUser.password);
    await app.openSettingsPage('Change Username');

    const input = page.locator('#newUsername');
    const status = page.locator('#newUsernameStatus');
    const continueButton = page.getByRole('button', { name: 'Continue', exact: true });
    const checked: string[] = [];
    page.on('request', (request) => {
      if (validateUrl.test(request.url())) {
        checked.push((request.postDataJSON() as { newUsername: string }).newUsername);
      }
    });

    await test.step('typing sends one check once it pauses, for the normalized username', async () => {
      await input.pressSequentially(` ${freeUsername.toUpperCase()} `);
      await expect(status).toHaveText('Username is available.');
      expect(checked).toEqual([freeUsername]);
    });

    await test.step('empty text and the own username send no check', async () => {
      await input.fill('');
      await expect(status).toBeHidden();
      await input.fill(testUser.username.toUpperCase());
      await page.clock.runFor(1000);
      await expect(status).toBeHidden();
      await expect(continueButton).toBeDisabled();
      expect(checked).toEqual([freeUsername]);
    });

    await test.step('a username checked before answers again without a new check', async () => {
      await input.fill(otherAccount.username);
      await expect(status).toHaveText('Username is already in use.');
      await expect(continueButton).toBeDisabled();
      await input.fill(freeUsername);
      await expect(status).toHaveText('Username is available.');
      await input.fill(otherAccount.username);
      await expect(status).toHaveText('Username is already in use.');
      expect(checked).toEqual([freeUsername, otherAccount.username]);
    });

    await test.step('a check refused by the rate limit is asked again', async () => {
      const limitedUsername = generateTestUsername();
      await page.route(validateUrl, (route) => route.fulfill({ status: 429, json: { code: 'RATE_LIMIT_EXCEEDED', statusCode: 429 } }), { times: 1 });
      await input.fill(limitedUsername);
      await expect(status).toHaveText('An unknown error occurred. Please try again.');
      await input.fill(freeUsername);
      await expect(status).toHaveText('Username is available.');
      await input.fill(limitedUsername);
      await expect(status).toHaveText('Username is available.');
      expect(checked.filter((name) => name === limitedUsername)).toHaveLength(2);
    });

    await test.step('an answer for a username that is no longer typed is not shown', async () => {
      const staleUsername = generateTestUsername();
      let release!: () => void;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(validateUrl, async (route) => {
        await released;
        await route.continue();
      }, { times: 1 });

      await input.fill(staleUsername);
      await expect.poll(() => checked.at(-1)).toBe(staleUsername);
      await input.fill(otherAccount.username);
      await expect(status).toHaveText('Username is already in use.');

      const answered = page.waitForResponse(validateUrl);
      release();
      await (await answered).finished();
      await expect(status).toHaveText('Username is already in use.');
    });
  });
  test('15.3 should change the username via the API, keeping the auth history and the weekly limit', async ({ apiUrl, testUser }) => {
    const baseUrl = WebApiService.versionedBaseUrl(apiUrl);
    const loginApi = new SrpLoginService({
      /**
       * Send an auth request straight to the API.
       */
      rawFetch: (endpoint: string, options?: RequestInit): Promise<Response> => fetch(`${baseUrl}${endpoint}`, options),
    });

    /**
     * Call a v2 endpoint as the test user's session.
     */
    const call = (method: string, path: string, body?: unknown): Promise<Response> => fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testUser.token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    /**
     * Change the username, answering the SRP challenge with the test password.
     */
    const changeUsername = async (newUsername: string): Promise<Response> => {
      const initiate = await call('GET', 'auth/change-username/initiate');
      if (!initiate.ok) {
        return initiate;
      }

      const challenge = (await initiate.json()) as { salt: string; serverEphemeral: string; encryptionType: string; encryptionSettings: string; srpIdentity: string };
      const credentials = await SrpAuthService.prepareCredentials(testUser.password, challenge.salt, challenge.encryptionType, challenge.encryptionSettings);
      const proof = await SrpAuthService.deriveClientProof(challenge.salt, challenge.srpIdentity, credentials.passwordHashString, challenge.serverEphemeral);
      return call('POST', 'auth/change-username', { newUsername, ...proof });
    };

    /**
     * Log in with the test password, throwing when the server refuses it.
     */
    const login = async (username: string): Promise<void> => {
      const challenge = await loginApi.initiateLogin(username);
      const credentials = await SrpAuthService.prepareCredentials(testUser.password, challenge.salt, challenge.encryptionType, challenge.encryptionSettings);
      await loginApi.validateLogin(username, credentials.passwordHashString, false, challenge);
    };

    const firstUsername = generateTestUsername();
    const secondUsername = generateTestUsername();

    await test.step('the change answers with the new username', async () => {
      const response = await changeUsername(firstUsername.toUpperCase());
      expect(response.status).toBe(200);
      expect(((await response.json()) as { username: string }).username).toBe(firstUsername);
    });

    await test.step('the new username logs in and the old one no longer does', async () => {
      await login(firstUsername);
      await expect(login(testUser.username)).rejects.toThrow();
    });

    await test.step('the auth log keeps the events under the old username, the change itself included', async () => {
      const response = await call('GET', 'security/authlogs');
      const { authLogs } = (await response.json()) as { authLogs: { eventType: string; username: string; isSuccess: boolean }[] };
      expect(authLogs.some(log => log.username === testUser.username && log.isSuccess)).toBe(true);
      expect(authLogs.some(log => log.eventType === 'username-change' && log.username === testUser.username && log.isSuccess)).toBe(true);
    });

    await test.step('the second change within 7 days is allowed, the third is refused', async () => {
      expect((await changeUsername(secondUsername)).status).toBe(200);
      const refused = await changeUsername(generateTestUsername());
      expect(refused.status).toBe(429);
      expect(((await refused.json()) as { code: string }).code).toBe('USERNAME_CHANGE_LIMIT_REACHED');
    });

    await test.step('a new account can take the previous username right away and sees none of the old auth log', async () => {
      const newOwner = await createTestUser(apiUrl, testUser.username);
      const response = await fetch(`${baseUrl}Security/authlogs`, { headers: { Authorization: `Bearer ${newOwner.token}` } });
      const { authLogs } = (await response.json()) as { authLogs: { eventType: string }[] };
      expect(authLogs.filter(log => log.eventType === 'register')).toHaveLength(1);
      expect(authLogs.some(log => log.eventType === 'username-change')).toBe(false);
    });
  });

  test('15.4 should limit the username checks of a username change per account', async ({ apiUrl, testUser }) => {
    /**
     * Check a username for a username change as the test user.
     */
    const validate = (newUsername: string): Promise<Response> => fetch(`${WebApiService.versionedBaseUrl(apiUrl)}Auth/change-username/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${testUser.token}` },
      body: JSON.stringify({ newUsername }),
    });

    await test.step('a format error does not count', async () => {
      expect(((await (await validate('a')).json()) as { code: string }).code).toBe('USERNAME_TOO_SHORT');
    });

    await test.step('the account itself and free usernames answer until the limit', async () => {
      expect(((await (await validate(testUser.username)).json()) as { code: string }).code).toBe('USERNAME_ALREADY_IN_USE');
      for (let i = 0; i < 19; i++) {
        expect((await validate(generateTestUsername())).status).toBe(200);
      }
    });

    await test.step('the next check is refused', async () => {
      const refused = await validate(generateTestUsername());
      expect(refused.status).toBe(429);
      expect(((await refused.json()) as { code: string }).code).toBe('RATE_LIMIT_EXCEEDED');
    });
  });
});
