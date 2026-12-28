/**
 * Category 71: Folder sharing, the content of a shared folder (Requires API)
 */
import { test, expect, TestClient } from '../fixtures';
import { createItemInFolder, createSharedFolder, openSharingPair, refreshVaultUntil, type SharingPair } from '../helpers/sharing';

/**
 * Sync and open a shared folder until the check passes on its item list.
 */
async function refreshFolderUntil(client: TestClient, folderName: string, check: () => Promise<void>): Promise<void> {
  await refreshVaultUntil(client, async () => {
    await client.popup.locator('[role="listbox"] button', { hasText: folderName }).click({ timeout: 2000 });
    await check();
  });
}

test.describe('71. Sharing: content', () => {
  let pair: SharingPair | undefined;

  test.afterEach(async () => {
    await TestClient.cleanupAll(pair?.owner, pair?.member);
  });

  test('71.1 should sync items added on either side of a shared folder', async ({ apiUrl }) => {
    test.setTimeout(120000);
    const folderName = 'Household';
    pair = await openSharingPair(apiUrl);
    const { owner, member } = pair;
    await createSharedFolder(pair, folderName);

    await test.step('the owner adds an item to the shared folder, which the member sees', async () => {
      await createItemInFolder(owner, folderName, 'Owner item');
      await refreshFolderUntil(member, folderName, () => expect(member.itemCard('Owner item')).toBeVisible({ timeout: 2000 }));
      await member.pause();
    });

    await test.step('the member adds an item to the shared folder, which the owner sees', async () => {
      await createItemInFolder(member, folderName, 'Member item');
      await refreshFolderUntil(owner, folderName, () => expect(owner.itemCard('Member item')).toBeVisible({ timeout: 2000 }));
      await owner.pause();
    });
  });
});
