/**
 * Category 70: Folder sharing, inviting and accepting (requires API)
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };

import { test, expect } from '../fixtures';
import { acceptInvitation, acceptInviteAccess, confirmFolderRemoval, confirmWithPassword, createFolder, createSharedFolder, inviteVerifiedPerson, inviteWithFingerprint, openSharingPair, ownAccountFingerprint, refreshVaultUntil, SHARED_FOLDER_URL } from '../helpers/sharing';
import { setCapability } from '../helpers/test-api';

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

    await test.step('the right-click menu of the folder opens its people, and renaming keeps to the length an invitation fits', async () => {
      const { page } = owner;
      const folderPill = page.locator('[data-folder-pill]', { hasText: folderName });
      await owner.openVault();
      await folderPill.click({ button: 'right' });
      await expect(page.locator('#folder-menu-share')).toHaveText(`${en.common.share} (2)`);
      await page.locator('#folder-menu-share').click();
      await expect(page.getByText(`${en.sharing.peopleTitle} (2/5)`)).toBeVisible();
      await owner.pause();
      await page.getByRole('button', { name: 'Close' }).click();
      await folderPill.click({ button: 'right' });
      await page.locator('#folder-menu-edit').click();
      await expect(page.locator('#folder-name')).toHaveAttribute('maxlength', '60');
      await page.getByRole('button', { name: 'Cancel' }).click();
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
      await expect(page.locator('#folder-people')).toHaveText('');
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
      await expect(page.locator('#folder-people')).toHaveText('2');
      await page.locator('#folder-people').click();
      await expect(page.getByText(`${en.sharing.peopleTitle} (2/5)`)).toBeVisible();
      await expect(page.locator(`[data-person="${memberUser.username}"]`)).toContainText(en.common.invited);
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

    await test.step('the member without items sees the empty folder instead of the empty vault message, unless folders are hidden', async () => {
      const { page } = member;
      const folderPill = page.locator('[data-folder-pill]');
      const emptyVault = page.getByText(en.items.home.importItemsText);
      await member.openVault();
      await expect(folderPill).toHaveCount(1);
      await expect(emptyVault).toHaveCount(0);
      await member.pause();
      await page.locator('#items-list-menu').click();
      await page.locator('#list-show-folders').click();
      await expect(emptyVault).toBeVisible();
      await expect(folderPill).toHaveCount(0);
      await page.locator('#items-list-menu').click();
      await page.locator('#list-show-folders').click();
      await member.openFolder('Household');
    });

    await test.step('the member leaves from the people dialog and is back at the vault without the folder', async () => {
      await expect(member.page.locator('#folder-people')).toHaveText('2');
      await member.page.locator('#folder-people').click();
      await expect(member.page.getByText(`${en.sharing.peopleTitle} (2)`)).toBeVisible();
      await member.page.getByRole('button', { name: en.sharing.leaveSharedFolder }).click();
      await member.pause();
      await confirmFolderRemoval(member, memberUser.password);
      await expect(member.page).toHaveURL(/\/items(\?.*)?$/);
      await expect(member.page.locator('[data-folder-pill]')).toHaveCount(0);
      await member.pause();
    });

    await test.step('the owner cannot manage the folder when the server refuses or cannot be reached, until a sync gets through', async () => {
      const { page } = owner;
      const unreachable = page.getByText(en.common.errors.serverNotAvailable);
      const offline = page.getByText(en.common.offlineMessage);
      await owner.openFolder('Household');
      await expect(page.locator('#folder-people')).toHaveText('1');
      await page.route(`${apiUrl}/**`, route => route.fulfill({ status: 500 }));
      await page.locator('#folder-people').click();
      await expect(unreachable).toBeVisible();
      await expect(page.locator('#invite-someone-new')).toBeHidden();
      await expect(page.locator('#turn-off-sharing')).toBeHidden();
      await owner.pause();
      await page.getByRole('button', { name: 'Close' }).click();
      await expect(page.getByTitle('Delete folder')).toHaveCount(0);
      // The failed request itself turns on offline mode, without a sync.
      await page.unroute(`${apiUrl}/**`);
      await page.route(`${apiUrl}/**`, route => route.abort());
      await page.locator('#folder-people').click();
      await expect(offline).toBeVisible();
      await expect(page.locator('#invite-someone-new')).toBeHidden();
      await owner.pause();
      await page.getByRole('button', { name: 'Close' }).click();
      await page.unroute(`${apiUrl}/**`);
      await page.getByRole('button', { name: 'Refresh' }).click();
      await expect(page.getByTitle('Delete folder')).toBeVisible();
      await page.locator('#folder-people').click();
      await expect(page.locator('#invite-someone-new')).toBeVisible();
      await expect(offline).toHaveCount(0);
      await expect(unreachable).toHaveCount(0);
      await page.getByRole('button', { name: 'Close' }).click();
    });

    await test.step('the owner deletes the folder', async () => {
      await owner.openFolder('Household');
      await expect(owner.page.locator('#folder-people')).toHaveText('1');
      await owner.page.getByTitle('Delete folder').click();
      await expect(owner.page.getByText(en.sharing.deleteSharedFolderConfirm.replace('{{folder}}', 'Household'))).toBeVisible();
      await confirmFolderRemoval(owner, ownerUser.password);
      await expect(owner.page).toHaveURL(/\/items(\?.*)?$/, { timeout: 20000 });
      await expect(owner.page.locator('[data-folder-pill]')).toHaveCount(0);
    });
  });

  test('70.4 should let the invited person decline an invitation and the owner withdraw one', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const { owner, member, ownerUser, memberUser } = await openSharingPair(app, newApp, apiUrl);
    const memberFingerprint = await ownAccountFingerprint(member);
    const ownerFingerprint = await ownAccountFingerprint(owner);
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
      await expect(owner.page.locator('#turn-off-sharing')).toBeVisible({ timeout: 15000 });
      await expect(invitedPerson).toHaveCount(0);
      await expect(owner.page).toHaveURL(SHARED_FOLDER_URL);
      await expect(owner.page.locator('#sharing-usage')).toHaveText(`Limit: ${en.sharing.peopleTitle} 1/5`);
      await owner.page.locator('#turn-off-sharing').click();
      await confirmWithPassword(owner, 'not-the-password');
      await expect(owner.page.getByText('Incorrect password')).toBeVisible();
      await expect(owner.page).toHaveURL(SHARED_FOLDER_URL);
      await confirmWithPassword(owner, ownerUser.password);
      await expect(owner.page.locator('#turn-off-sharing')).toHaveCount(0, { timeout: 15000 });
      await expect(owner.page).not.toHaveURL(SHARED_FOLDER_URL);
      await owner.pause();
      await owner.page.getByRole('button', { name: 'Close' }).click();
    });

    await test.step('the owner withdraws an invitation to another folder, which the member still sees with folders hidden', async () => {
      await createFolder(owner, 'Travel');
      await owner.page.locator('#folder-people').click();
      await owner.page.locator('#invite-someone-new').click();
      await owner.page.locator(`[data-person-option="${memberUser.username}"]`).click();
      await owner.page.locator('#invite-wizard-next').click();
      await acceptInviteAccess(owner, 'Travel');
      await owner.page.locator('#invite-wizard-confirm').click();
      await expect(invitedPerson).toContainText(`${en.common.member} · ${en.common.invited}`);
      await member.openVault();
      await member.page.locator('#items-list-menu').click();
      await member.page.locator('#list-show-folders').click();
      await expect(member.page.locator('#new-folder-button')).toHaveCount(0);
      await member.page.keyboard.press('Escape');
      await refreshVaultUntil(member, () => expect(invitation).toBeVisible({ timeout: 2000 }));
      await invitedPerson.getByRole('button', { name: en.common.withdraw }).click();
      await expect(owner.page.getByText(en.sharing.withdrawInvitationConfirm.replace('{{username}}', memberUser.username))).toBeVisible();
      // Escape closes the top dialog only.
      await owner.page.keyboard.press('Escape');
      await expect(owner.page.locator('#confirm-modal')).toHaveCount(0);
      await invitedPerson.getByRole('button', { name: en.common.withdraw }).click();
      await owner.page.locator('#confirmButton').click();
      await expect(owner.page.locator('#turn-off-sharing')).toBeVisible({ timeout: 15000 });
      await expect(invitedPerson).toHaveCount(0);
      await expect(owner.page).toHaveURL(SHARED_FOLDER_URL);
      // The button that had the focus is gone, and Escape still closes the dialog.
      await owner.page.keyboard.press('Escape');
      await expect(owner.page.locator('#turn-off-sharing')).toHaveCount(0);
      await owner.pause();
    });

    await test.step('the member can no longer accept it, after which it is gone', async () => {
      await invitation.click();
      const accept = member.page.locator('#accept-invitation');
      await expect(member.page.locator('#invitation-summary')).toHaveText(`${ownerUser.username} wants to share the folder Travel with you.`);
      await member.page.locator('#inviter-fingerprint').fill(ownerFingerprint.slice(0, -1));
      await expect(accept).toBeDisabled();
      await member.page.locator('#inviter-fingerprint').fill(ownerFingerprint);
      await accept.click();
      await expect(member.page.getByText(en.common.errors.unknownErrorTryAgain)).toBeVisible();
      await member.page.getByRole('button', { name: 'Close' }).click();
      await expect(invitation).toHaveCount(0);
      await expect(member.page.locator('[data-folder-pill]')).toHaveCount(0);
      await member.pause();
    });
  });

  test('70.5 should accept without a verification number when the inviter is already verified', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member, ownerUser, memberUser } = pair;
    await createSharedFolder(pair, 'Household');
    await createFolder(owner, 'Travel');
    await owner.page.locator('#folder-people').click();
    await owner.page.locator('#invite-someone-new').click();
    await owner.page.locator(`[data-person-option="${memberUser.username}"]`).click();
    await owner.page.locator('#invite-wizard-next').click();
    await acceptInviteAccess(owner, 'Travel');
    await owner.page.locator('#invite-wizard-confirm').click();
    await expect(owner.page.locator(`[data-person="${memberUser.username}"]`)).toContainText(en.common.invited, { timeout: 10000 });

    await refreshVaultUntil(member, () => expect(member.page.locator('[data-invitation]')).toBeVisible({ timeout: 2000 }));
    await member.page.locator('[data-invitation]').click();
    await expect(member.page.locator('#invitation-summary')).toHaveText(`${ownerUser.username} wants to share the folder Travel with you.`);
    await expect(member.page.locator('#inviter-fingerprint')).toHaveCount(0);
    await member.pause();
    await member.page.locator('#accept-invitation').click();
    await expect(member.page).toHaveURL(SHARED_FOLDER_URL);
  });

  test('70.6 should show the sharing limits and stop offering invitations once they are reached', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const { owner, member, ownerUser, memberUser } = await openSharingPair(app, newApp, apiUrl);
    const { page } = owner;
    const invite = page.locator('#invite-someone-new');
    const limitReached = page.locator('#sharing-limit-reached');
    const memberFingerprint = await ownAccountFingerprint(member);

    /**
     * Set a capability of the owner and wait until the people dialog of a folder shows it. It is set again while it does not,
     * because a request that was reading the rules meanwhile makes the server cache the old ones for a minute.
     */
    const setAndAwait = async (key: string, value: number, folderName: string, text: string): Promise<void> => {
      await setCapability(apiUrl, ownerUser.username, key, value);
      await refreshVaultUntil(owner, async () => {
        await owner.openFolder(folderName);
        await page.locator('#folder-people').click();
        const isShown = await page.getByText(text).waitFor({ timeout: 2000 }).then(() => true, () => false);
        await page.getByRole('button', { name: 'Close' }).click();
        if (!isShown) {
          await setCapability(apiUrl, ownerUser.username, key, value);
        }
        expect(isShown).toBe(true);
      });
    };

    await test.step('a shared folder with one other person is full', async () => {
      await createFolder(owner, 'Household');
      await setAndAwait('folder-sharing-max-folders', 1, 'Household', `Limit: ${en.sharing.sharedFolders} 0/1`);
      await inviteWithFingerprint(owner, 'Household', memberFingerprint, memberUser.username);
      await setAndAwait('folder-sharing-max-people', 2, 'Household', `${en.sharing.peopleTitle} (2/2)`);
      await page.locator('#folder-people').click();
      await expect(limitReached).toBeHidden();
      await page.locator('#invite-someone-new').click();
      await expect(page.locator('#confirm-modal')).toContainText(en.sharing.errors.peopleLimitReached);
      await page.locator('#confirmButton').click();
      await expect(page.locator('#confirm-modal')).toHaveCount(0);
      await owner.pause();
      await page.getByRole('button', { name: 'Close' }).click();
    });

    await test.step('a second folder cannot be shared', async () => {
      await createFolder(owner, 'Travel');
      await page.locator('#folder-people').click();
      await expect(limitReached).toHaveText(en.sharing.errors.folderLimitReached);
      await expect(invite).toBeHidden();
      await owner.pause();
      await page.getByRole('button', { name: 'Close' }).click();
    });

    await test.step('with one more folder allowed, the same person can be invited to it', async () => {
      await setAndAwait('folder-sharing-max-folders', 2, 'Travel', `Limit: ${en.sharing.sharedFolders} 1/2`);
      await inviteVerifiedPerson(owner, 'Travel', memberUser.username);
    });
  });
});
