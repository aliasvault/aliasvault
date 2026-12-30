/**
 * Category 71: Folder sharing, the content of a shared folder (requires API)
 */
import { readFileSync } from 'node:fs';

import { test, expect } from '../fixtures';
import { acceptFullAccess, createFolder, createSharedFolder, inviteVerifiedPerson, openSharingPair, refreshVaultUntil, SHARED_FOLDER_URL } from '../helpers/sharing';
import { setCapability } from '../helpers/test-api';

import type { WebApp } from '../fixtures/WebApp';
import type { Locator } from '@playwright/test';

const ATTACHMENT_NAME = 'travel-notes.txt';
const OLD_PASSWORD = 'Passw0rd-travel';

/**
 * The card of an item in the vault list.
 */
function card(app: WebApp, name: string): Locator {
  return app.page.locator('.credential-card', { hasText: name });
}

/**
 * Sync and open a shared folder until the check passes on its item list.
 */
async function refreshFolderUntil(app: WebApp, folderName: string, check: () => Promise<void>): Promise<void> {
  await refreshVaultUntil(app, async () => {
    await app.page.getByRole('button', { name: folderName }).first().click({ timeout: 2000 });
    await check();
  });
}

/**
 * Check that the open item page shows the login, password history, custom field, 2FA code and attachment the test gave the item.
 */
async function expectFullItem(app: WebApp): Promise<void> {
  const main = app.page.getByRole('main');
  await expect(main.getByText('Frequent flyer', { exact: true })).toBeVisible();
  await expect(main.locator('input[value="FF-12345"]')).toBeVisible();
  await expect(main.locator('input[value="traveller"]')).toBeVisible();
  await expect(main.getByText('Travel code', { exact: true })).toBeVisible();
  await expect(main.locator('.totp-code')).toHaveText(/^\d{3} \d{3}$/);
  await expect(main.getByText(ATTACHMENT_NAME, { exact: false })).toBeVisible();

  await main.getByTitle('View history').click();
  await expect(app.page.locator(`input[value="${OLD_PASSWORD}"]`)).toBeVisible();
  await app.page.getByRole('button', { name: 'Close' }).click();
}

test.describe('71. Sharing: content', () => {
  test('71.1 should sync items added on either side of a shared folder', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const folderName = 'Household';
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await createSharedFolder(pair, folderName);

    await test.step('the owner adds an item to the shared folder, which the member sees', async () => {
      await owner.openFolder(folderName);
      await owner.createItem('Owner item');
      await refreshFolderUntil(member, folderName, () => expect(card(member, 'Owner item')).toBeVisible({ timeout: 2000 }));
      await member.pause();
    });

    await test.step('the member adds an item to the shared folder, which the owner sees', async () => {
      await member.createItem('Member item');
      await refreshFolderUntil(owner, folderName, () => expect(card(owner, 'Member item')).toBeVisible({ timeout: 2000 }));
      await owner.pause();
    });
  });

  test('71.2 should take all content of an item along when it moves into a shared folder and back out', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const folderName = 'Travel';
    const itemName = 'Airline';
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    const { page } = owner;

    await test.step('the owner has a personal item with a login, a changed password, a custom field, a 2FA code and an attachment', async () => {
      await owner.createLogin(itemName, { username: 'traveller', password: OLD_PASSWORD });
      await page.getByRole('link', { name: 'Edit item' }).click();
      await page.locator('#password').fill('Passw0rd-travel-2');
      await page.locator('[data-add-field-menu]').last().click();
      await page.locator('#add-custom-fields').click();
      await page.getByRole('button', { name: 'Add Custom Field', exact: true }).click();
      await page.locator('#custom-field-label-input').fill('Frequent flyer');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByLabel('Frequent flyer').fill('FF-12345');

      await page.locator('[data-add-field-menu]').last().click();
      await page.getByRole('button', { name: 'Two-factor authentication', exact: true }).click();
      await page.locator('#add-totp-name').click();
      await page.locator('#totp-name').fill('Travel code');
      await page.locator('#totp-secret').fill('JBSWY3DPEHPK3PXP');
      await page.locator('#save-totp-code').click();

      await page.locator('[data-add-field-menu]').last().click();
      await page.getByRole('button', { name: 'Attachments', exact: true }).click();
      await page.locator('input[type="file"]').setInputFiles({ name: ATTACHMENT_NAME, mimeType: 'text/plain', buffer: Buffer.from('Window seat, please.') });
      await expect(page.getByText(ATTACHMENT_NAME, { exact: false })).toBeVisible();

      await owner.saveItemButton().click();
      await expect(page.getByText('Item updated successfully')).toBeVisible();
      await expectFullItem(owner);
      await owner.pause();
    });

    await createSharedFolder(pair, folderName);

    await test.step('the owner moves the item into the shared folder after a warning', async () => {
      await owner.openVault();
      await card(owner, itemName).click({ button: 'right' });
      await page.locator('#item-menu-move').click();
      await page.getByRole('button', { name: folderName }).last().click();
      await expect(page.getByRole('heading', { name: 'Move 1 item?' })).toBeVisible();
      await acceptFullAccess(owner, folderName);
      await page.getByRole('button', { name: 'Move', exact: true }).last().click();
      await expect(page.getByText(`Moved 1 item to ${folderName}`)).toBeVisible();
      await expect(card(owner, itemName)).toHaveCount(0);
      await owner.pause();
    });

    await test.step('the owner still sees the whole item, now in the shared folder', async () => {
      await owner.openFolder(folderName);
      await card(owner, itemName).click();
      await expectFullItem(owner);
    });

    await test.step('the member sees the item with all its content', async () => {
      await refreshFolderUntil(member, folderName, () => expect(card(member, itemName)).toBeVisible({ timeout: 2000 }));
      await card(member, itemName).click();
      await expectFullItem(member);
      await member.pause();
    });

    await test.step('the owner moves the item back out of the shared folder after a warning', async () => {
      await owner.openFolder(folderName);
      await card(owner, itemName).click({ button: 'right' });
      await page.locator('#item-menu-move').click();
      await page.getByRole('button', { name: 'No folder' }).click();
      await expect(page.getByText('The moved items leave the shared folder, so other people will no longer be able to see them.')).toBeVisible();
      await page.getByRole('button', { name: 'Move', exact: true }).last().click();
      await expect(page.getByText('Moved 1 item')).toBeVisible();
      await owner.openVault();
      await card(owner, itemName).click();
      await expectFullItem(owner);
      await owner.pause();
    });

    await test.step('the member no longer has the item', async () => {
      await refreshFolderUntil(member, folderName, () => expect(card(member, itemName)).toHaveCount(0, { timeout: 2000 }));
      await member.pause();
    });
  });

  test('71.3 should export a shared folder for its owner only', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const folderName = 'Household';
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    await createSharedFolder(pair, folderName);
    await owner.openFolder(folderName);
    await owner.createItem('Shared item');
    await refreshFolderUntil(member, folderName, () => expect(card(member, 'Shared item')).toBeVisible({ timeout: 2000 }));

    /**
     * Export the vault to CSV from the settings page.
     */
    const exportCsv = async ({ page }: WebApp, password: string): Promise<string> => {
      await page.getByRole('button', { name: 'Export to CSV' }).click();
      await page.locator('#confirmButton').click();
      await page.locator('#password-confirm').fill(password);
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#password-confirm').press('Enter')]);
      return readFileSync(await download.path(), 'utf8');
    };

    await test.step('the export of the owner holds the shared folder', async () => {
      await owner.openSettingsPage('Import / Export');
      await expect(owner.page.getByRole('button', { name: 'Export to CSV' })).toBeVisible();
      await expect(owner.page.locator('#export-left-out-notice')).toBeHidden();
      expect(await exportCsv(owner, ownerUser.password)).toContain(`Shared item,${folderName},`);
    });

    await test.step('the member is told shared folders are left out, and they are', async () => {
      await member.openSettingsPage('Import / Export');
      await expect(member.page.locator('#export-left-out-notice')).toBeVisible();
      expect(await exportCsv(member, memberUser.password)).not.toContain('Shared item');
      await member.pause();
    });
  });

  test('71.4 should keep saving changes for someone in more than 32 shared folders', async ({ app, newApp, apiUrl }) => {
    test.setTimeout(300_000);
    const ownedCount = 20;
    const joinedCount = 12;
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    const secondClient = await newApp();
    await Promise.all([ownerUser, memberUser].map(user => setCapability(apiUrl, user.username, 'folder-sharing-max-folders', ownedCount)));

    /**
     * Create folders with an item in each and share them with the other person, who was verified before.
     */
    const shareFolders = async (from: WebApp, names: string[], username: string): Promise<void> => {
      for (const name of names) {
        await createFolder(from, name);
        await from.createItem(`Item in ${name}`);
        await inviteVerifiedPerson(from, name, username);
      }
    };

    await test.step('the member owns 20 shared folders and is invited to 12 of the owner', async () => {
      await createSharedFolder(pair, 'Joined 01');
      const joined = Array.from({ length: joinedCount - 1 }, (_, i) => `Joined ${String(i + 2).padStart(2, '0')}`);
      const owned = Array.from({ length: ownedCount }, (_, i) => `Owned ${String(i + 1).padStart(2, '0')}`);
      await Promise.all([shareFolders(owner, joined, memberUser.username), shareFolders(member, owned, ownerUser.username)]);
    });

    await test.step('the member accepts every invitation', async () => {
      const invitations = member.page.locator('[data-invitation]');
      for (let remaining = joinedCount - 1; remaining > 0; remaining--) {
        await refreshVaultUntil(member, () => expect(invitations).toHaveCount(remaining, { timeout: 2000 }));
        await invitations.first().click();
        await member.page.locator('#accept-invitation').click();
        await expect(member.page).toHaveURL(SHARED_FOLDER_URL);
      }
    });

    await test.step('a new item in the personal vault and one in a shared folder reach the server', async () => {
      await member.openVault();
      await member.createItem('Personal item');
      await member.openFolder('Joined 01');
      await member.createItem('Shared item');
      await refreshFolderUntil(owner, 'Joined 01', () => expect(card(owner, 'Shared item')).toBeVisible({ timeout: 2000 }));

      await secondClient.login(memberUser.username, memberUser.password);
      await expect(card(secondClient, 'Personal item')).toBeVisible();
      await secondClient.pause();
    });

    await test.step('deleting an item from every folder at once reaches the server', async () => {
      const { page } = member;
      const itemCount = ownedCount + joinedCount + 1;
      await member.openVault();
      await page.locator('#items-list-menu').click();
      await page.locator('#list-show-folders').click();
      await page.keyboard.press('Escape');
      await card(member, 'Personal item').click({ modifiers: ['ControlOrMeta'] });
      await page.locator('#selection-action-bar').getByRole('button', { name: 'Select all' }).click();
      await page.locator('#selection-delete').click();
      await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
      await expect(page.getByText(`Deleted ${itemCount} items`)).toBeVisible({ timeout: 20000 });

      await refreshVaultUntil(secondClient, () => expect(card(secondClient, 'Personal item')).toHaveCount(0, { timeout: 2000 }));
      await refreshFolderUntil(owner, 'Joined 01', () => expect(card(owner, 'Shared item')).toHaveCount(0, { timeout: 2000 }));
    });
  });
});
