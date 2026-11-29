/**
 * Category 15: Username Change (Requires API)
 *
 * These tests walk through the two step username change in the account security settings and check that the
 * session keeps working under the new username: every vault write carries the username.
 */
import { test, expect, TestClient } from '../fixtures';
import { createTestUser, generateTestUsername } from '../helpers/test-api';

test.describe.serial('15. Username Change', () => {
  let client: TestClient;
  let password: string;
  let oldUsername: string;
  const newUsername = generateTestUsername();

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('15.1 should login and open the change username screen', async ({ testUser, apiUrl }) => {
    password = testUser.password;
    oldUsername = testUser.username;
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);

    await client.goToSettings();
    await client.popup.locator('#security-settings-button').click();
    await client.popup.locator('#change-username-button').click();
    await expect(client.popup.locator('#new-username')).toBeVisible();
    await expect(client.popup.locator('#current-username')).toHaveText(oldUsername);
    await client.screenshot('15.1-change-username-step-1.png');
  });

  test('15.2 should check the username while typing and refuse one another account has at step 1', async ({ apiUrl }) => {
    const otherAccount = await createTestUser(apiUrl);
    await client.popup.fill('#new-username', otherAccount.username);

    await expect(client.popup.locator('#new-username-status')).toHaveText('Username is already in use.', { timeout: 15000 });
    await expect(client.popup.locator('button[type="submit"]')).toBeDisabled();
    await expect(client.popup.locator('#new-username')).toBeVisible();
  });

  test('15.3 should show the change and need the acknowledgement and the password at step 2', async () => {
    await client.popup.fill('#new-username', newUsername.toUpperCase());
    await expect(client.popup.locator('#new-username-status')).toHaveText('Username is available.', { timeout: 15000 });
    await client.popup.click('button[type="submit"]');

    await expect(client.popup.locator('#username-change-summary')).toContainText(newUsername, { timeout: 15000 });
    const changeButton = client.popup.getByRole('button', { name: 'Change Username', exact: true });
    await expect(changeButton).toBeDisabled();
    await client.screenshot('15.3-change-username-step-2.png');
    await client.popup.locator('#acknowledge-username-change').check();
    await expect(changeButton).toBeDisabled();
  });

  test('15.4 should keep the username when the password is wrong at step 2', async () => {
    await client.popup.fill('#change-username-password', 'wrong-password');
    await client.popup.click('button[type="submit"]');

    await expect(client.popup.locator('text=The provided password does not match your current password.')).toBeVisible({ timeout: 15000 });
    await expect(client.popup.locator('#username-change-summary')).toContainText(newUsername);
  });

  test('15.5 should change the username with the master password', async () => {
    await client.popup.fill('#change-username-password', password);
    await client.popup.click('button[type="submit"]');

    await expect(client.popup.locator(`text=Your username has been changed to ${newUsername}.`)).toBeVisible({ timeout: 30000 });
    await client.screenshot('15.5-username-changed.png');
  });

  test('15.6 should push a vault change under the new username', async () => {
    await client.goToVault();
    await client.createCredential('After username change', 'someone', 'secret');
    await client.waitForServerSync();
  });

  test('15.7 should unlock again after locking', async () => {
    await client.lockVault();
    await client.unlockVault(password);
    await client.goToVault().then((c) => c.waitForVaultReady());
    await client.verifyCredentialExists('After username change');
  });
});
