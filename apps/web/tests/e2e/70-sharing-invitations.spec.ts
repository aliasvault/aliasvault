/**
 * Category 70: Folder sharing, inviting and accepting (requires API)
 */
import { sharingText } from '@aliasvault/client/sharing/SharingView';

import { test, expect } from '../fixtures';
import { acceptInvitation, confirmFolderRemoval, createFolder, createSharedFolder, inviteWithFingerprint, openSharingPair, ownAccountFingerprint, refreshVaultUntil, SHARED_FOLDER_URL } from '../helpers/sharing';

test.describe('70. Sharing: invitations', () => {
  test('70.1 should share a folder with someone by exchanging account fingerprints', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const folderName = 'Household';
    const itemName = 'Shared item';
    const { owner, member, memberUser } = await openSharingPair(app, newApp, apiUrl);
    const memberFingerprint = await ownAccountFingerprint(member);
    const ownerFingerprint = await ownAccountFingerprint(owner);

    await test.step('the owner has a personal folder with an item in it', async () => {
      await createFolder(owner, folderName);
      await owner.createItem(itemName);
    });

    await test.step('the owner invites the member with the member\'s fingerprint, which shares the folder', async () => {
      await inviteWithFingerprint(owner, folderName, memberFingerprint, memberUser.username);
      await expect(owner.page).toHaveURL(SHARED_FOLDER_URL);
      await expect(owner.page.getByText(itemName, { exact: true })).toBeVisible();
      await owner.pause();
    });

    await test.step('the member accepts with the owner\'s fingerprint and sees the folder with its item', async () => {
      await acceptInvitation(member, ownerFingerprint);
      await expect(member.page.getByText(itemName, { exact: true })).toBeVisible();
      await member.pause();
    });
  });

  test('70.2 should remove someone from the people to invite, who then needs their fingerprint again', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const { owner, member, memberUser } = await openSharingPair(app, newApp, apiUrl);
    const memberFingerprint = await ownAccountFingerprint(member);
    const { page } = owner;

    await test.step('someone invited before is offered for the next folder without their fingerprint', async () => {
      await createFolder(owner, 'Household');
      await inviteWithFingerprint(owner, 'Household', memberFingerprint, memberUser.username);
      await createFolder(owner, 'Travel');
      await page.locator('#folder-people').click();
      await page.locator('#invite-someone-new').click();
      await expect(page.locator(`[data-person-option="${memberUser.username}"]`)).toBeVisible();
      await owner.pause();
    });

    await test.step('removing them leaves only the fingerprint field, and their open invitation stays', async () => {
      await page.locator(`[data-remove-person="${memberUser.username}"]`).click();
      await page.locator('#confirmButton').click();
      await expect(page.locator('#invite-wizard-fingerprint')).toBeVisible();
      await owner.pause();
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('button', { name: 'Close' }).click();
      await owner.openFolder('Household');
      await page.locator('#folder-people').click();
      await expect(page.locator(`[data-person="${memberUser.username}"]`)).toContainText(sharingText.invited);
      await page.getByRole('button', { name: 'Close' }).click();
    });

    await test.step('their fingerprint invites them again', async () => {
      await inviteWithFingerprint(owner, 'Travel', memberFingerprint, memberUser.username);
    });
  });

  test('70.3 should let a member leave a shared folder and its owner delete it', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    await createSharedFolder(pair, 'Household');

    await test.step('the member leaves from the people dialog and is back at the vault without the folder', async () => {
      await member.page.locator('#folder-people').click();
      await member.page.getByRole('button', { name: sharingText.leaveSharedFolder }).click();
      await member.pause();
      await confirmFolderRemoval(member, memberUser.password);
      await expect(member.page).toHaveURL(/\/items(\?.*)?$/);
      await expect(member.page.locator('[data-folder-pill]')).toHaveCount(0);
      await member.pause();
    });

    await test.step('the owner deletes the folder', async () => {
      await owner.openFolder('Household');
      await owner.page.getByTitle('Delete folder').click();
      await confirmFolderRemoval(owner, ownerUser.password);
      await expect(owner.page.getByText(sharingText.sharedFolderDeleted)).toBeVisible();
      await expect(owner.page).toHaveURL(/\/items(\?.*)?$/);
      await expect(owner.page.locator('[data-folder-pill]')).toHaveCount(0);
    });
  });

  test('70.4 should let the invited person decline an invitation and the owner withdraw one', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const { owner, member, memberUser } = await openSharingPair(app, newApp, apiUrl);
    const memberFingerprint = await ownAccountFingerprint(member);
    const invitation = member.page.locator('[data-invitation]');
    const invitedPerson = owner.page.locator(`[data-person="${memberUser.username}"]`);

    await test.step('the member declines, which leaves them without the invitation and the folder', async () => {
      await createFolder(owner, 'Household');
      await inviteWithFingerprint(owner, 'Household', memberFingerprint, memberUser.username);
      await refreshVaultUntil(member, () => expect(invitation).toBeVisible({ timeout: 2000 }));
      await invitation.click();
      await member.pause();
      await member.page.locator('#decline-invitation').click();
      await expect(invitation).toHaveCount(0);
      await expect(member.page.locator('[data-folder-pill]')).toHaveCount(0);
    });

    await test.step('the owner no longer sees them as invited, and the folder stays shared until they turn sharing off', async () => {
      await owner.page.locator('#folder-people').click();
      await expect(owner.page.getByText(sharingText.nobodyElseInFolder)).toBeVisible({ timeout: 15000 });
      await expect(invitedPerson).toHaveCount(0);
      await expect(owner.page).toHaveURL(SHARED_FOLDER_URL);
      await owner.page.locator('#turn-off-sharing').click();
      await expect(owner.page.getByText(sharingText.shareFolderHint)).toBeVisible({ timeout: 15000 });
      await expect(owner.page).not.toHaveURL(SHARED_FOLDER_URL);
      await owner.pause();
      await owner.page.getByRole('button', { name: 'Close' }).click();
    });

    await test.step('the owner withdraws an invitation to another folder, which stays shared', async () => {
      await createFolder(owner, 'Travel');
      await owner.page.locator('#folder-people').click();
      await owner.page.locator('#invite-someone-new').click();
      await owner.page.locator(`[data-person-option="${memberUser.username}"]`).click();
      await owner.page.locator('#invite-wizard-next').click();
      await owner.page.getByRole('checkbox', { name: sharingText.acceptFullAccess }).click();
      await owner.page.locator('#invite-wizard-confirm').click();
      await expect(invitedPerson).toContainText(sharingText.invited);
      await refreshVaultUntil(member, () => expect(invitation).toBeVisible({ timeout: 2000 }));
      await invitedPerson.getByRole('button', { name: sharingText.withdraw }).click();
      await expect(owner.page.getByText(sharingText.nobodyElseInFolder)).toBeVisible({ timeout: 15000 });
      await expect(invitedPerson).toHaveCount(0);
      await expect(owner.page).toHaveURL(SHARED_FOLDER_URL);
      await owner.pause();
    });

    await test.step('the invitation is gone for the member', async () => {
      await refreshVaultUntil(member, () => expect(invitation).toHaveCount(0, { timeout: 2000 }));
      await expect(member.page.locator('[data-folder-pill]')).toHaveCount(0);
      await member.pause();
    });
  });

  test('70.5 should not turn a shared folder back into a personal one without the owner\'s signature', async ({ app, newApp, apiUrl }) => {
    const { owner, member, ownerUser, memberUser } = await openSharingPair(app, newApp, apiUrl);
    await createFolder(owner, 'Household');
    await inviteWithFingerprint(owner, 'Household', await ownAccountFingerprint(member), memberUser.username);

    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerUser.token}` };
    const { groups } = await (await fetch(`${apiUrl}/v2/groups`, { headers })).json() as { groups: Array<{ groupId: string; manifests: Array<{ manifestId: string }> }> };
    const response = await fetch(`${apiUrl}/v2/groups/${groups[0].groupId}/manifests/${groups[0].manifests[0].manifestId}/unshare`, { method: 'POST', headers, body: JSON.stringify({ signature: 'A'.repeat(86) + '==' }) });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe('SIGNATURE_INVALID');
  });
});
