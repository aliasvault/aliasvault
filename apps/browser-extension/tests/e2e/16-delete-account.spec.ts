/**
 * Category 16: Account Deletion (Requires API)
 *
 * These tests walk through the two step account deletion in the account security settings and check that the account is gone afterwards.
 */
import { test, expect, TestClient } from '../fixtures';

test.describe.serial('16. Account Deletion', () => {
  let client: TestClient;
  let username: string;
  let password: string;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('16.1 should show the username to retype and only continue once it matches', async ({ testUser, apiUrl }) => {
    username = testUser.username;
    password = testUser.password;
    client = await TestClient.create();
    await client.login(apiUrl, username, password);

    await client.goToSettings();
    await client.popup.locator('#security-settings-button').click();
    await client.popup.locator('#delete-account-button').click();

    const continueButton = client.popup.getByRole('button', { name: 'Continue', exact: true });
    await expect(client.popup.locator('label[for="delete-account-username"] code')).toHaveText(username);
    await expect(continueButton).toBeDisabled();
    await client.screenshot('16.1-delete-account-step-1.png');

    await client.popup.fill('#delete-account-username', `${username}x`);
    await expect(continueButton).toBeDisabled();
    await client.popup.fill('#delete-account-username', username.toUpperCase());
    await continueButton.click();
    await expect(client.popup.locator('#delete-account-password')).toBeVisible();
    await client.screenshot('16.1-delete-account-step-2.png');
  });

  test('16.2 should delete the account and return to the login page', async () => {
    await client.popup.fill('#delete-account-password', password);
    await client.popup.getByRole('button', { name: 'Delete My Account' }).click();
    const loginButton = client.popup.getByRole('button', { name: 'Log in', exact: true });
    await expect(loginButton).toBeVisible({ timeout: 30000 });

    await client.popup.fill('input[type="text"]', username);
    await client.popup.fill('input[type="password"]', password);
    await loginButton.click();
    await expect(client.popup.getByText('Invalid username or password')).toBeVisible({ timeout: 15000 });
  });
});
