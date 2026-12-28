/**
 * Category 73: A shared folder that cannot be opened (requires API)
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };

import { test, expect } from '../fixtures';
import { confirmFolderRemoval, createSharedFolder, openSharingPair, refreshVaultUntil, SHARED_FOLDER_URL } from '../helpers/sharing';
import { writeUndecryptableSharedManifest } from '../helpers/vault-tamper';

import type { WebApp } from '../fixtures/WebApp';

/**
 * Open the unavailable folder, press its leave or delete button, and confirm with the master password.
 */
async function removeUnavailableFolder(app: WebApp, button: string, password: string): Promise<void> {
  await app.page.locator('[data-unavailable-folder]').click();
  await app.page.locator(button).click();
  await confirmFolderRemoval(app, password);
  await expect(app.page.locator('[data-unavailable-folder]')).toHaveCount(0);
}

test.describe('73. Sharing: unavailable folder', () => {
  test('73.1 should show a damaged shared folder as unavailable, keep the rest of the vault, and leave or delete it', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const folderName = 'Household';
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    const unavailable = member.page.locator('[data-unavailable-folder]');

    await test.step('the member has an item of their own and a shared folder', async () => {
      await member.createItem('Own item');
      await createSharedFolder(pair, folderName);
    });

    await test.step('the shared folder is damaged and shows as unavailable, while the own item stays', async () => {
      const manifestId = SHARED_FOLDER_URL.exec(member.page.url())?.[1] ?? '';
      await writeUndecryptableSharedManifest(apiUrl, ownerUser, manifestId);
      await refreshVaultUntil(member, () => expect(unavailable).toBeVisible({ timeout: 2000 }));
      await expect(unavailable).toContainText(folderName);
      await expect(member.page.locator(`[data-folder-pill="${manifestId}"]`)).toHaveCount(0);
      await expect(member.page.getByText('Own item', { exact: true })).toBeVisible();
      await member.pause();
    });

    await test.step('it is still shown after reopening the app without a connection', async () => {
      await member.page.route(`${apiUrl}/**`, route => route.abort());
      await member.page.reload();
      await member.page.locator('#password').fill(memberUser.password);
      await member.page.locator('#unlock-button').click();
      await expect(unavailable).toContainText(folderName);
      await member.pause();
      await member.page.unroute(`${apiUrl}/**`);
    });

    await test.step('the member leaves it', async () => {
      await refreshVaultUntil(member, () => expect(unavailable).toBeVisible({ timeout: 2000 }));
      await unavailable.click();
      await expect(member.page.getByText(`${en.sharing.unavailableHint} (Code: E-503)`)).toBeVisible();
      await member.pause();
      await member.page.getByRole('button', { name: 'Close' }).click();
      await removeUnavailableFolder(member, '#leave-unavailable-folder', memberUser.password);
      await expect(member.page.getByText('Own item', { exact: true })).toBeVisible();
    });

    await test.step('the owner deletes it', async () => {
      await refreshVaultUntil(owner, () => expect(owner.page.locator('[data-unavailable-folder]')).toBeVisible({ timeout: 2000 }));
      await removeUnavailableFolder(owner, '#delete-unavailable-folder', ownerUser.password);
    });
  });
});
