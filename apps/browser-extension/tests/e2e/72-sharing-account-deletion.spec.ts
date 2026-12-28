/**
 * Category 72: Folder sharing and account deletion (Requires API)
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };

import { test, expect, TestClient } from '../fixtures';
import { createSharedFolder, openFolder, openSharingPair, type SharingPair } from '../helpers/sharing';

/**
 * Open the delete account page from the security settings.
 */
async function openDeleteAccount(client: TestClient): Promise<void> {
  await client.goToSettings();
  await client.popup.locator('#security-settings-button').click();
  await client.popup.locator('#delete-account-button').click();
}

test.describe('72. Sharing: account deletion', () => {
  let pair: SharingPair | undefined;

  test.afterEach(async () => {
    await TestClient.cleanupAll(pair?.owner, pair?.member);
  });

  test('72.1 should refuse to delete an owner who shares a folder until the folder is deleted', async ({ apiUrl }) => {
    test.setTimeout(120000);
    const folderName = 'Household';
    pair = await openSharingPair(apiUrl);
    const { owner, ownerUser } = pair;
    await createSharedFolder(pair, folderName);

    await test.step('once the username is confirmed, the page explains why the account cannot be deleted instead of asking for the password', async () => {
      await openDeleteAccount(owner);
      await owner.popup.fill('#delete-account-username', ownerUser.username);
      await owner.popup.getByRole('button', { name: 'Continue', exact: true }).click();
      await expect(owner.popup.getByText(en.settings.securitySettings.deleteAccount.deleteSharedFoldersFirst)).toBeVisible();
      await owner.pause();
      await expect(owner.popup.locator('#delete-account-password')).toHaveCount(0);
      await owner.popup.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(owner.popup.locator('#delete-account-username')).toHaveValue(ownerUser.username);
    });

    await test.step('the owner deletes the shared folder for everyone', async () => {
      await openFolder(owner, folderName);
      await owner.popup.getByTitle('Delete Folder').click();
      await owner.popup.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
      await owner.popup.fill('#confirm-master-password', ownerUser.password);
      await owner.popup.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(owner.popup.locator('#confirm-master-password')).toBeHidden();
      await owner.goToVault();
      await expect(owner.popup.locator('[role="listbox"] button', { hasText: folderName })).toHaveCount(0);
    });

    await test.step('now the owner can delete their account', async () => {
      await openDeleteAccount(owner);
      await owner.popup.fill('#delete-account-username', ownerUser.username);
      await owner.popup.getByRole('button', { name: 'Continue', exact: true }).click();
      await owner.popup.fill('#delete-account-password', ownerUser.password);
      await owner.popup.getByRole('button', { name: 'Delete My Account' }).click();
      await expect(owner.popup.getByRole('button', { name: 'Log in', exact: true })).toBeVisible({ timeout: 30000 });
    });
  });
});
