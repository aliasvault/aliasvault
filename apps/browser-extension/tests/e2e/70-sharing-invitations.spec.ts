/**
 * Category 70: Folder sharing, inviting and accepting (Requires API)
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };

import { test, expect, TestClient } from '../fixtures';
import { acceptInvitation, confirmFolderRemoval, createFolder, createItemInFolder, createSharedFolder, inviteWithFingerprint, openFolder, openSharingPair, ownAccountFingerprint, SHARED_FOLDER_URL, type SharingPair } from '../helpers/sharing';

test.describe('70. Sharing: invitations', () => {
  let pair: SharingPair | undefined;

  test.afterEach(async () => {
    await TestClient.cleanupAll(pair?.owner, pair?.member);
  });

  test('70.1 should share a folder with someone by exchanging account fingerprints', async ({ apiUrl }) => {
    test.setTimeout(120000);
    const folderName = 'Household';
    const itemName = 'Shared item';
    pair = await openSharingPair(apiUrl);
    const { owner, member, memberUser } = pair;
    const memberFingerprint = await ownAccountFingerprint(member);
    const ownerFingerprint = await ownAccountFingerprint(owner);

    await test.step('the owner has a personal folder with an item in it', async () => {
      await createFolder(owner, folderName);
      await createItemInFolder(owner, folderName, itemName);
    });

    await test.step('the owner invites the member with the member\'s fingerprint, which shares the folder', async () => {
      await inviteWithFingerprint(owner, folderName, memberFingerprint, memberUser.username);
      await expect(owner.popup).toHaveURL(SHARED_FOLDER_URL);
      await expect(owner.itemCard(itemName)).toBeVisible();
      await owner.pause();
    });

    await test.step('the member accepts with the owner\'s fingerprint and sees the folder with its item', async () => {
      await acceptInvitation(member, ownerFingerprint);
      await expect(member.itemCard(itemName)).toBeVisible();
      await member.pause();
    });
  });

  test('70.2 should let a member leave a shared folder and its owner delete it', async ({ apiUrl }) => {
    test.setTimeout(120000);
    pair = await openSharingPair(apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    await createSharedFolder(pair, 'Household');

    await test.step('the member without items sees the empty folder instead of the empty vault message, unless folders are hidden', async () => {
      const { popup } = member;
      const emptyVault = popup.getByText(en.settings.importWebNote);
      await openFolder(member, 'Household');
      await expect(emptyVault).toHaveCount(0);
      await member.goToVault();
      await expect(popup.locator('[role="listbox"] button', { hasText: 'Household' })).toBeVisible();
      await expect(emptyVault).toHaveCount(0);
      await member.pause();
      await popup.locator('#items-list-menu').click();
      await popup.locator('#list-show-folders').click();
      await expect(emptyVault).toBeVisible();
      await popup.locator('#items-list-menu').click();
      await popup.locator('#list-show-folders').click();
      await openFolder(member, 'Household');
    });

    await test.step('the member leaves from the people dialog and is back at the vault without the folder', async () => {
      await member.popup.locator('#folder-people').click();
      await member.popup.getByRole('button', { name: en.sharing.leaveSharedFolder }).click();
      await confirmFolderRemoval(member, en.sharing.leaveSharedFolder, memberUser.password);
      await expect(member.popup).toHaveURL(/\/items$/, { timeout: 20000 });
      await expect(member.popup.getByText('Household')).toHaveCount(0);
      await member.pause();
    });

    await test.step('the owner deletes the folder', async () => {
      await openFolder(owner, 'Household');
      await owner.popup.getByTitle('Delete folder').click();
      await confirmFolderRemoval(owner, 'Delete', ownerUser.password);
      await expect(owner.popup).toHaveURL(/\/items$/, { timeout: 20000 });
      await expect(owner.popup.getByText('Household')).toHaveCount(0);
    });
  });

  test('70.3 should turn a shared folder nobody else is in back into a personal one with the master password', async ({ apiUrl }) => {
    test.setTimeout(120000);
    pair = await openSharingPair(apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    const { popup } = owner;
    await createFolder(owner, 'Household');
    await createItemInFolder(owner, 'Household', 'Shared item');
    await inviteWithFingerprint(owner, 'Household', await ownAccountFingerprint(member), memberUser.username);
    await popup.locator('#folder-people').click();
    await popup.getByRole('button', { name: en.common.withdraw }).click();
    await popup.getByRole('button', { name: en.common.withdraw }).last().click();
    await popup.locator('#turn-off-sharing').click();
    const password = popup.locator('[aria-modal="true"] input[type="password"]');

    await test.step('a wrong password changes nothing', async () => {
      await password.fill('not-the-password');
      await password.press('Enter');
      await expect(popup.getByText('Incorrect password')).toBeVisible();
      await expect(popup).toHaveURL(SHARED_FOLDER_URL);
    });

    await test.step('the right one makes the folder personal again, with its item', async () => {
      await password.fill(ownerUser.password);
      await password.press('Enter');
      await expect(popup.locator('#turn-off-sharing')).toHaveCount(0, { timeout: 20000 });
      await expect(popup).not.toHaveURL(SHARED_FOLDER_URL);
      await popup.getByRole('button', { name: 'Close' }).click();
      await expect(owner.itemCard('Shared item')).toBeVisible();
    });
  });
});
