/**
 * Category 71: Folder sharing, the content of a shared folder (Requires API)
 */
import { test, expect, TestClient, openTestPage, waitForCredentialSaved, ButtonSelectors, FieldSelectors } from '../fixtures';
import { createItemInFolder, createSharedFolder, openFolder, openSharingPair, refreshVaultUntil, type SharingPair } from '../helpers/sharing';

import type { Locator, Page } from '@playwright/test';

/**
 * Sync and open a shared folder until the check passes on its item list.
 */
async function refreshFolderUntil(client: TestClient, folderName: string, check: () => Promise<void>): Promise<void> {
  await refreshVaultUntil(client, async () => {
    await client.popup.locator('[role="listbox"] button', { hasText: folderName }).click({ timeout: 2000 });
    await check();
  });
}

/**
 * Create a login for a site in the open folder or vault list and wait until it is pushed.
 */
async function createLoginForSite(client: TestClient, name: string, domain: string): Promise<void> {
  await client.openAddCredentialForm();
  await client.popup.fill(FieldSelectors.ITEM_NAME, name);
  await client.popup.fill(FieldSelectors.LOGIN_URL, `https://${domain}`);
  await client.popup.fill(FieldSelectors.LOGIN_USERNAME, 'jane');
  await client.popup.fill(FieldSelectors.LOGIN_PASSWORD, 'OldPassword1!');
  await client.popup.click(ButtonSelectors.SAVE);
  await waitForCredentialSaved(client.popup, name);
  await client.waitForServerSync();
}

/**
 * Log in to a site with a new password and return the save prompt, along with its page.
 */
async function logInWithNewPassword(client: TestClient, domain: string): Promise<{ page: Page; prompt: Locator }> {
  const page = await openTestPage(client.context, `https://${domain}/login`);
  await page.fill('input#username', 'jane');
  await page.fill('input#password', 'NewPassword1!');
  // Clicked from script, as the autofill popup may cover the button.
  await page.locator('button[type="submit"]').evaluate((button: HTMLElement) => button.click());
  const prompt = page.locator('aliasvault-save-prompt');
  await expect(prompt.locator('.av-save-prompt--visible')).toBeAttached({ timeout: 10000 });
  return { page, prompt };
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

  test('71.2 should name the shared folder a changed password goes into, and prefer a personal login', async ({ apiUrl }) => {
    test.setTimeout(120000);
    const folderName = 'Household';
    pair = await openSharingPair(apiUrl);
    const { owner, member } = pair;
    await createSharedFolder(pair, folderName);
    await member.popup.evaluate(() => chrome.storage.local.set({ loginSaveEnabled: true }));

    // The shared logins are newer than the personal one.
    await member.goToVault();
    await createLoginForSite(member, 'My login', 'both-logins.com');
    for (const [name, domain] of [['Shared login', 'both-logins.com'], ['Only shared login', 'shared-login.com']]) {
      await openFolder(owner, folderName);
      await createLoginForSite(owner, name, domain);
    }
    await refreshFolderUntil(member, folderName, () => expect(member.itemCard('Only shared login')).toBeVisible({ timeout: 2000 }));

    await test.step('the personal login is the one to update', async () => {
      const { page, prompt } = await logInWithNewPassword(member, 'both-logins.com');
      await expect(prompt.locator('.av-save-prompt__item-name')).toHaveText('My login');
      await expect(prompt.locator('.av-save-prompt__shared-folder')).toHaveCount(0);
      await page.close();
    });

    await test.step('a login that is only in the shared folder names that folder', async () => {
      const { page, prompt } = await logInWithNewPassword(member, 'shared-login.com');
      await expect(prompt.locator('.av-save-prompt__item-name')).toHaveText('Only shared login');
      await expect(prompt.locator('.av-save-prompt__shared-folder')).toHaveText(folderName);
      await page.close();
    });
  });
});
