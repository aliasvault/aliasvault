/**
 * Category 72: Folder sharing and account deletion (requires API)
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };

import { test, expect } from '../fixtures';
import { acceptInvitation, createFolder, createSharedFolder, inviteWithFingerprint, openSharingPair, ownAccountFingerprint, refreshVaultUntil, SHARED_FOLDER_URL } from '../helpers/sharing';
import { getVaultSnapshotHeader } from '../helpers/test-api';

import type { WebApp } from '../fixtures/WebApp';
import type { TestUser } from '../helpers/test-api';

/**
 * Start deleting the account and check that, once the username is confirmed, the page explains why the account cannot be deleted
 * instead of asking for the password, and that Back returns to the first step.
 */
async function expectDeletionRefused(app: WebApp, user: TestUser): Promise<void> {
  await app.openSettingsPage('Delete Account');
  await app.page.locator('#username').fill(user.username);
  await app.page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(app.page.getByText(en.settings.securitySettings.deleteAccount.deleteSharedFoldersFirst)).toBeVisible();
  await app.pause();
  await expect(app.page.locator('#password')).toHaveCount(0);
  await app.page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(app.page.locator('#username')).toHaveValue(user.username);
}

/**
 * Delete the logged-in account through the delete account page, then check it can no longer log in.
 */
async function deleteAccount(app: WebApp, user: TestUser): Promise<void> {
  await app.openSettingsPage('Delete Account');
  await app.page.locator('#username').fill(user.username);
  await app.page.getByRole('button', { name: 'Continue', exact: true }).click();
  await app.page.locator('#password').fill(user.password);
  await app.page.getByRole('button', { name: 'Delete My Account' }).click();
  await expect(app.page).toHaveURL(/\/user\/start$/);

  await app.page.goto('/user/login');
  await app.submitLogin(user.username, user.password);
  await expect(app.page.getByText('Invalid username or password')).toBeVisible();
}

/**
 * Start an account deletion straight on the API, as a client that skips the check would.
 */
async function initiateDeletionOnApi(apiUrl: string, user: TestUser): Promise<{ status: number; code: string }> {
  const response = await fetch(`${apiUrl}/v2/auth/delete-account/initiate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
    body: JSON.stringify({ username: user.username }),
  });
  return { status: response.status, code: ((await response.json()) as { code: string }).code };
}

/**
 * The ids of the manifests the API serves an account.
 */
async function servedManifestIds(apiUrl: string, user: TestUser): Promise<string[]> {
  const snapshot = await getVaultSnapshotHeader<{ manifests: Array<{ manifestId: string }> }>(apiUrl, user.token);
  return snapshot.manifests.map(manifest => manifest.manifestId);
}

test.describe('72. Sharing: account deletion', () => {
  test('72.1 should refuse to delete an owner who shares a folder until the other person is removed', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const folderName = 'Household';
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    const memberFingerprint = await ownAccountFingerprint(member);
    const ownerFingerprint = await ownAccountFingerprint(owner);
    let manifestId = '';

    await test.step('an open invitation to the owner\'s folder already blocks the deletion of their account', async () => {
      await createFolder(owner, folderName);
      await inviteWithFingerprint(owner, folderName, memberFingerprint, memberUser.username);
      await expectDeletionRefused(owner, ownerUser);
      await owner.pause();
    });

    await test.step('the API refuses it too, whatever the client shows', async () => {
      expect(await initiateDeletionOnApi(apiUrl, ownerUser)).toEqual({ status: 400, code: 'ACCOUNT_DELETION_SHARED_MANIFESTS_IN_USE' });
    });

    await test.step('once the member accepted, the deletion is still refused', async () => {
      await acceptInvitation(member, ownerFingerprint);
      manifestId = SHARED_FOLDER_URL.exec(member.page.url())?.[1] ?? '';
      expect(await servedManifestIds(apiUrl, memberUser)).toContain(manifestId);
      await expectDeletionRefused(owner, ownerUser);
    });

    await test.step('the owner removes the member, which leaves them alone in the shared folder', async () => {
      await owner.openFolder(folderName);
      await expect(owner.page).toHaveURL(SHARED_FOLDER_URL);
      await owner.page.locator('#folder-people').click();
      await owner.page.locator(`[data-person="${memberUser.username}"]`).getByRole('button', { name: en.common.remove }).click();
      await owner.page.locator('#confirmButton').click();
      await owner.page.locator('#password-confirm').fill(ownerUser.password);
      await owner.page.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(owner.page.locator('#turn-off-sharing')).toBeVisible({ timeout: 15000 });
      await expect(owner.page.locator(`[data-person="${memberUser.username}"]`)).toHaveCount(0);
      await owner.pause();
      await owner.page.getByRole('button', { name: 'Close' }).click();
    });

    await test.step('the member lost the folder, and the API no longer serves it to them', async () => {
      expect(await servedManifestIds(apiUrl, memberUser)).not.toContain(manifestId);
      await refreshVaultUntil(member, () => expect(member.page.locator('[data-folder-pill]')).toHaveCount(0, { timeout: 2000 }));
      await member.pause();
    });

    await test.step('now the owner can delete their account', async () => {
      await deleteAccount(owner, ownerUser);
    });
  });

  test('72.2 should let a member delete their account, after which the owner can delete theirs', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    await createSharedFolder(pair, 'Travel');

    await test.step('the owner cannot delete their account while the member is in the folder', async () => {
      await expectDeletionRefused(owner, ownerUser);
    });

    await test.step('being in somebody else\'s shared folder does not block deleting your own account', async () => {
      await deleteAccount(member, memberUser);
    });

    await test.step('with the member gone, nobody else depends on the folder and the owner can delete their account', async () => {
      await deleteAccount(owner, ownerUser);
    });
  });
});
