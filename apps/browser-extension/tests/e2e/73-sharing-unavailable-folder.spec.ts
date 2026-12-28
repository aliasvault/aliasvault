/**
 * Category 73: A shared folder that cannot be opened (Requires API)
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };

import { test, expect, TestClient } from '../fixtures';
import { confirmFolderRemoval, createSharedFolder, openSharingPair, refreshVaultUntil, SHARED_FOLDER_URL, type SharingPair } from '../helpers/sharing';
import { writeUndecryptableSharedManifest } from '../helpers/vault-tamper';

test.describe('73. Sharing: unavailable folder', () => {
  let pair: SharingPair | undefined;

  test.afterEach(async () => {
    await TestClient.cleanupAll(pair?.owner, pair?.member);
  });

  test('73.1 should show a damaged shared folder as unavailable, keep the rest of the vault, and leave or delete it', async ({ apiUrl }) => {
    test.setTimeout(120000);
    const folderName = 'Household';
    pair = await openSharingPair(apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    const unavailable = member.popup.locator('[data-unavailable-folder]');

    await test.step('the member has an item of their own and a shared folder', async () => {
      await member.goToVault().then((c) => c.createCredential('Own item', 'own@example.com', 'Password1!'));
      await member.waitForServerSync();
      await createSharedFolder(pair!, folderName);
    });

    await test.step('the shared folder is damaged and shows as unavailable, while the own item stays', async () => {
      const manifestId = SHARED_FOLDER_URL.exec(member.popup.url())?.[1] ?? '';
      await writeUndecryptableSharedManifest(apiUrl, ownerUser, manifestId);
      await refreshVaultUntil(member, () => expect(unavailable).toBeVisible({ timeout: 2000 }));
      await expect(unavailable).toContainText(folderName);
      await expect(member.itemCard('Own item')).toBeVisible();
      await member.pause();
    });

    await test.step('it is still shown after locking and unlocking without a connection', async () => {
      await member.enableOfflineMode();
      await member.lockVault();
      await member.unlockVault(memberUser.password);
      await member.goToVault();
      await expect(unavailable).toContainText(folderName);
      await member.disableOfflineMode(apiUrl);
    });

    await test.step('the member leaves it', async () => {
      await refreshVaultUntil(member, () => expect(unavailable).toBeVisible({ timeout: 2000 }));
      await unavailable.click();
      await expect(member.popup.getByText(`${en.sharing.unavailableHint} (Code: E-503)`)).toBeVisible();
      await expect(member.popup.locator('#leave-unavailable-folder')).toBeVisible();
      await member.pause();
      await member.popup.locator('#leave-unavailable-folder').click();
      await confirmFolderRemoval(member, en.sharing.leaveSharedFolder, memberUser.password);
      await expect(unavailable).toHaveCount(0, { timeout: 20000 });
      await expect(member.itemCard('Own item')).toBeVisible();
    });

    await test.step('the owner deletes it', async () => {
      const ownerUnavailable = owner.popup.locator('[data-unavailable-folder]');
      await refreshVaultUntil(owner, () => expect(ownerUnavailable).toBeVisible({ timeout: 2000 }));
      await ownerUnavailable.click();
      await owner.popup.locator('#delete-unavailable-folder').click();
      await confirmFolderRemoval(owner, 'Delete', ownerUser.password);
      await expect(ownerUnavailable).toHaveCount(0, { timeout: 20000 });
    });
  });
});
