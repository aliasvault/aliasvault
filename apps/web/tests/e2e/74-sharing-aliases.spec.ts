/**
 * Category 74: Folder sharing, email aliases of items that move into or out of a shared folder (requires API and SMTP service)
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };

import { test, expect } from '../fixtures';
import { acceptFullAccess, acceptInvitation, acceptInviteAccess, confirmFolderRemoval, confirmWithPassword, createFolder, createSharedFolder, inviteWithFingerprint, openSharingPair, ownAccountFingerprint, refreshVaultUntil, SHARED_FOLDER_URL } from '../helpers/sharing';
import { requireSmtp, sendMail } from '../helpers/smtp';
import { setAliasLimit } from '../helpers/test-api';

import type { WebApp } from '../fixtures/WebApp';

const FOLDER = 'Household';

/**
 * A new alias and a way to mail it.
 */
function newAlias(): { address: string; mail: (subject: string) => Promise<void> } {
  const address = `e2e_${Math.random().toString(36).substring(2, 10)}@example.tld`;
  /**
   * Send a mail to the alias.
   */
  const mail = (subject: string): Promise<void> => sendMail({ from: 'sender@example.com', to: address, subject, text: subject, html: `<p>${subject}</p>` });
  return { address, mail };
}

/** Create a login with an alias in the folder that is open. */
async function createAliasItem(app: WebApp, name: string, address: string): Promise<void> {
  await app.page.locator('#topBarQuickCreateButton').click();
  await app.page.locator('#serviceName').fill(name);
  await app.page.locator('#quickIdentitySubmit').click();
  // The form moves focus to the name shortly after it opens, which would take what is typed into the email field.
  await expect(app.page.locator('#service-name')).toBeFocused();
  await app.switchLoginToEmail();
  await app.page.locator('#email').fill(address);
  await app.saveItemButton().click();
  await expect(app.page.getByText('Item created successfully')).toBeVisible();
}

/** Open an item of the vault list, or of the shared folder. */
async function openItem(app: WebApp, name: string, inFolder: boolean): Promise<void> {
  await refreshVaultUntil(app, async () => {
    if (inFolder) {
      await app.page.getByRole('button', { name: FOLDER }).first().click({ timeout: 2000 });
    }
    await app.page.locator('.credential-card', { hasText: name }).click({ timeout: 2000 });
  });
}

/** Move an item of the open list to the recently deleted items. */
async function deleteItem(app: WebApp, name: string): Promise<void> {
  await app.page.locator('.credential-card', { hasText: name }).click({ button: 'right' });
  await app.page.locator('#item-menu-delete').click();
  await app.page.getByRole('button', { name: "Yes, I'm sure" }).click();
  await expect(app.page.locator('.credential-card', { hasText: name })).toHaveCount(0);
}

/** Move an item of the open list to a folder, ticking what sharing means when the folder is a shared one. */
async function moveItem(app: WebApp, name: string, folder: string, toShared: boolean): Promise<void> {
  await app.page.locator('.credential-card', { hasText: name }).first().click({ button: 'right' });
  await app.page.locator('#item-menu-move').click();
  await app.page.getByRole('button', { name: folder }).last().click();
  const confirm = app.page.getByRole('button', { name: 'Move', exact: true }).last();
  if (toShared) {
    await expect(confirm).toBeDisabled();
    await acceptFullAccess(app, folder);
  }
  await confirm.click();
  await expect(app.page.getByText('Moved 1 item')).toBeVisible();
}

test.describe('74. Sharing: email aliases', () => {
  test.beforeAll(requireSmtp);

  test('74.1 should move an alias along with its item, sharing new mail only', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const alias = newAlias();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await owner.openVault();
    await createAliasItem(owner, 'Shop', alias.address);
    await alias.mail('Before');
    await createSharedFolder(pair, FOLDER);
    await owner.openVault();

    await test.step('nothing moves while the alias cannot, and the dialog says so', async () => {
      const transfer = '**/email-claims/transfer';
      await owner.page.route(transfer, route => route.abort());
      await owner.page.locator('.credential-card', { hasText: 'Shop' }).click({ button: 'right' });
      await owner.page.locator('#item-menu-move').click();
      await owner.page.getByRole('button', { name: FOLDER }).last().click();
      await acceptFullAccess(owner, FOLDER);
      await owner.page.getByRole('button', { name: 'Move', exact: true }).last().click();
      await expect(owner.page.locator('#move-items-dialog').getByText(en.common.errors.unknownErrorTryAgain)).toBeVisible();
      await owner.page.unroute(transfer);
      await owner.page.getByRole('button', { name: 'Cancel' }).click();
      await expect(owner.page.locator('.credential-card', { hasText: 'Shop' })).toBeVisible();
    });

    await moveItem(owner, 'Shop', FOLDER, true);
    await alias.mail('After');

    await openItem(member, 'Shop', true);
    await expect(member.page.getByText('After', { exact: true })).toBeVisible();
    await expect(member.page.getByText('Before', { exact: true })).toHaveCount(0);
    await openItem(owner, 'Shop', true);
    await expect(owner.page.getByText('After', { exact: true })).toBeVisible();
    await expect(owner.page.locator('#move-alias-here')).toHaveCount(0);
  });

  test('74.2 should share the aliases of an existing folder, and hand them back when it is no longer shared', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const alias = newAlias();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    const memberFingerprint = await ownAccountFingerprint(member);
    const ownerFingerprint = await ownAccountFingerprint(owner);

    await test.step('the owner shares a folder that holds an alias, so the member reads its mail', async () => {
      await createFolder(owner, FOLDER);
      await createAliasItem(owner, 'Shop', alias.address);
      await owner.openFolder(FOLDER);
      await createAliasItem(owner, 'Elsewhere', 'me@another-provider.com');
      const lookup = owner.page.waitForRequest('**/email-claims/lookup');
      await inviteWithFingerprint(owner, FOLDER, memberFingerprint, pair.memberUser.username);
      // The server is not told about addresses that are not on its own domains.
      expect((await lookup).postDataJSON()).toEqual({ addresses: [alias.address] });
      await acceptInvitation(member, ownerFingerprint);
      await alias.mail('Shared');
      await openItem(member, 'Shop', true);
      await expect(member.page.getByText('Shared', { exact: true })).toBeVisible();
    });

    await test.step('turning sharing off after taking the member out makes the folder personal again and the alias keeps working', async () => {
      await owner.openFolder(FOLDER);
      await owner.page.locator('#folder-people').click();
      await owner.page.locator(`[data-person="${pair.memberUser.username}"]`).getByRole('button', { name: en.common.remove }).click();
      await confirmFolderRemoval(owner, pair.ownerUser.password);
      await owner.page.locator('#turn-off-sharing').click({ timeout: 30000 });
      await confirmWithPassword(owner, pair.ownerUser.password);
      await expect(owner.page).not.toHaveURL(SHARED_FOLDER_URL, { timeout: 30000 });
      await owner.page.getByRole('button', { name: 'Close' }).click();
      await alias.mail('Back');
      await openItem(owner, 'Shop', true);
      await expect(owner.page.getByText('Shared', { exact: true })).toBeVisible();
      await expect(owner.page.getByText('Back', { exact: true })).toBeVisible();
      await expect(owner.page.locator('#move-alias-here')).toHaveCount(0);
    });
  });

  test('74.3 should never give a member an alias they only typed into a shared item', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const [active, deleted] = [newAlias(), newAlias()];
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await owner.openVault();
    await createAliasItem(owner, 'Private', active.address);
    await owner.openVault();
    await createAliasItem(owner, 'Old', deleted.address);
    await owner.openVault();
    await deleteItem(owner, 'Old');
    await expect(sendMailRefused(deleted)).resolves.toBe(true);
    await createSharedFolder(pair, FOLDER);

    await member.openFolder(FOLDER);
    await createAliasItem(member, 'Typed active', active.address);
    await member.openFolder(FOLDER);
    await createAliasItem(member, 'Typed deleted', deleted.address);

    await test.step('the owner syncs and changes something, which moves nothing', async () => {
      await openItem(owner, 'Typed active', true);
      await owner.openVault();
      await owner.createItem('Unrelated');
      await active.mail('Mine');
      await expect(sendMailRefused(deleted)).resolves.toBe(true);
      await openItem(owner, 'Private', false);
      await expect(owner.page.getByText('Mine', { exact: true })).toBeVisible();
      await openItem(member, 'Typed active', true);
      await expect(member.page.getByText(/already used by another account/)).toBeVisible();
      await expect(member.page.getByText('Mine', { exact: true })).toHaveCount(0);
    });

    await test.step('the alias keeps working after the owner deletes their own item, until no item uses it', async () => {
      await owner.openVault();
      await deleteItem(owner, 'Private');
      await active.mail('Still mine');
      await owner.openFolder(FOLDER);
      await deleteItem(owner, 'Typed active');
      await expect(sendMailRefused(active)).resolves.toBe(true);
    });
  });

  test('74.4 should give a member the alias of an item they move to their personal vault', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const alias = newAlias();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await owner.openVault();
    await createAliasItem(owner, 'Shop', alias.address);
    await createSharedFolder(pair, FOLDER);
    await owner.openVault();
    await moveItem(owner, 'Shop', FOLDER, true);

    await openItem(member, 'Shop', true);
    await member.page.goBack();
    await moveItem(member, 'Shop', 'No folder', false);
    await alias.mail('Taken');
    await openItem(member, 'Shop', false);
    await expect(member.page.getByText('Taken', { exact: true })).toBeVisible();
  });

  test('74.5 should leave an alias with its owner when an item somebody else typed it into moves to another shared folder', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const alias = newAlias();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await owner.openVault();
    await createAliasItem(owner, 'Private', alias.address);
    await createSharedFolder(pair, FOLDER);
    await member.openFolder(FOLDER);
    await createAliasItem(member, 'Typed', alias.address);

    await test.step('the owner shares a second folder and moves the item there', async () => {
      await createFolder(owner, 'Second');
      await owner.page.locator('#folder-people').click();
      await owner.page.locator('#invite-someone-new').click();
      await owner.page.locator(`[data-person-option="${pair.memberUser.username}"]`).click();
      await owner.page.locator('#invite-wizard-next').click();
      await expect(owner.page.getByText(en.sharing.fullAccessAliases)).toHaveCount(0);
      await acceptInviteAccess(owner, 'Second');
      await owner.page.locator('#invite-wizard-confirm').click();
      await expect(owner.page.locator(`[data-person="${pair.memberUser.username}"]`)).toContainText(en.common.invited);
      await owner.page.getByRole('button', { name: 'Close' }).click();
      await openItem(owner, 'Typed', true);
      await owner.page.goBack();
      await moveItem(owner, 'Typed', 'Second', true);
    });

    await alias.mail('Mine');
    await openItem(owner, 'Private', false);
    await expect(owner.page.getByText('Mine', { exact: true })).toBeVisible();
    await expect(owner.page.locator('#move-alias-here')).toHaveCount(0);
  });

  test('74.6 should give the aliases of a deleted shared folder back to its owner', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const alias = newAlias();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner } = pair;
    await owner.openVault();
    await createAliasItem(owner, 'Shop', alias.address);
    await createSharedFolder(pair, FOLDER);
    await owner.openVault();
    await moveItem(owner, 'Shop', FOLDER, true);

    await owner.openFolder(FOLDER);
    await owner.page.getByTitle('Delete folder').click();
    await expect(owner.page.getByText(en.sharing.deleteSharedFolderWithAliasesConfirm.replace('{{folder}}', FOLDER))).toBeVisible();
    await confirmFolderRemoval(owner, pair.ownerUser.password);
    await expect(owner.page).toHaveURL(/\/items(\?.*)?$/, { timeout: 20000 });
    // The owner's next vault write switches off the aliases no item uses anymore.
    await owner.createItem('Unrelated');
    await expect(sendMailRefused(alias)).resolves.toBe(true);

    await owner.openVault();
    await createAliasItem(owner, 'Shop again', alias.address);
    await alias.mail('Again');
    await openItem(owner, 'Shop again', false);
    await expect(owner.page.getByText('Again', { exact: true })).toBeVisible();
  });

  test('74.7 should keep an alias working when sharing its folder fails halfway, and share it on the next try', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const alias = newAlias();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    const memberFingerprint = await ownAccountFingerprint(member);
    const ownerFingerprint = await ownAccountFingerprint(owner);
    await createFolder(owner, FOLDER);
    await createAliasItem(owner, 'Shop', alias.address);

    await test.step('the write that moves the contents never reaches the server', async () => {
      const writes = /\/v2\/vault$/;
      let isAborted = false;
      // The shared folder is created first; the vault write after it is the one that carries the contents.
      await owner.page.route(writes, async route => {
        if (route.request().method() !== 'POST' || isAborted) {
          return route.fallback();
        }
        isAborted = true;
        return route.abort();
      });
      await owner.openFolder(FOLDER);
      await owner.page.locator('#folder-people').click();
      await owner.page.locator('#invite-someone-new').click();
      await owner.page.locator('#invite-wizard-fingerprint').fill(memberFingerprint);
      await owner.page.locator('#invite-wizard-next').click();
      await expect(owner.page.getByText(en.sharing.fullAccessAliases)).toBeVisible();
      await acceptInviteAccess(owner, FOLDER);
      await owner.page.locator('#invite-wizard-confirm').click();
      await expect(owner.page.getByText(en.common.errors.unknownErrorTryAgain)).toBeVisible({ timeout: 30000 });
      expect(isAborted).toBe(true);
      await owner.page.unroute(writes);
      await alias.mail('Between');
    });

    await test.step('inviting again shares the folder with its contents', async () => {
      await owner.page.locator('#invite-wizard-confirm').click();
      await expect(owner.page.locator(`[data-person="${pair.memberUser.username}"]`)).toContainText(en.common.invited, { timeout: 30000 });
      await owner.page.getByRole('button', { name: 'Close' }).click();
    });

    await acceptInvitation(member, ownerFingerprint);
    await alias.mail('Shared');
    await openItem(member, 'Shop', true);
    await expect(member.page.getByText('Shared', { exact: true })).toBeVisible();
    await owner.openVault();
    await expect(owner.page.getByRole('button', { name: FOLDER })).toHaveCount(1);
  });

  test('74.8 should count every alias in a shared folder towards the limit of its owner', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const [ownerAlias, movedAlias, createdAlias] = [newAlias(), newAlias(), newAlias()];
    const limitReached = en.apiErrors.SHARED_FOLDER_ALIAS_LIMIT_REACHED;
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await createSharedFolder(pair, FOLDER);
    await setAliasLimit(apiUrl, pair.ownerUser.username, 1);

    await test.step('an owner at the limit can still move their own alias into the folder', async () => {
      await owner.openVault();
      await createAliasItem(owner, 'Mine', ownerAlias.address);
      await ownerAlias.mail('Before the move');
      await owner.openVault();
      await moveItem(owner, 'Mine', FOLDER, true);
      await ownerAlias.mail('After the move');
    });

    await test.step('a member cannot move an alias into it, and the item stays where it was', async () => {
      await refreshVaultUntil(member, async () => {
        await member.page.getByRole('button', { name: FOLDER }).first().click({ timeout: 2000 });
        await expect(member.page.locator('.credential-card', { hasText: 'Mine' })).toBeVisible({ timeout: 2000 });
      });
      await member.openVault();
      await createAliasItem(member, 'Theirs', movedAlias.address);
      await movedAlias.mail('Personal');
      await member.openVault();
      await member.page.locator('.credential-card', { hasText: 'Theirs' }).click({ button: 'right' });
      await member.page.locator('#item-menu-move').click();
      await member.page.getByRole('button', { name: FOLDER }).last().click();
      await acceptFullAccess(member, FOLDER);
      await member.page.getByRole('button', { name: 'Move', exact: true }).last().click();
      await expect(member.page.locator('#move-items-dialog').getByText(limitReached)).toBeVisible();
      await member.page.getByRole('button', { name: 'Cancel' }).click();
      await expect(member.page.locator('.credential-card', { hasText: 'Theirs' })).toBeVisible();
      await movedAlias.mail('Still personal');
    });

    await test.step('an alias a member creates in it is not claimed, and the item says why', async () => {
      await member.openFolder(FOLDER);
      await createAliasItem(member, 'New', createdAlias.address);
      await openItem(member, 'New', true);
      await expect(member.page.getByText(limitReached)).toBeVisible();
      await expect(createdAlias.mail('Refused')).rejects.toThrow();
    });

    await test.step('with room for one more the move goes through', async () => {
      await setAliasLimit(apiUrl, pair.ownerUser.username, 2);
      await member.openVault();
      await moveItem(member, 'Theirs', FOLDER, true);
      await openItem(owner, 'Theirs', true);
      await movedAlias.mail('Shared');
      await expect(owner.page.getByText('Shared', { exact: true })).toBeVisible({ timeout: 30000 });
    });
  });

  test('74.9 should keep an alias working when its shared folder is deleted while a personal item of the owner uses it', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const [used, unused] = [newAlias(), newAlias()];
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await createSharedFolder(pair, FOLDER);
    await owner.openFolder(FOLDER);
    await createAliasItem(owner, 'Shared', used.address);
    await owner.openFolder(FOLDER);
    await createAliasItem(owner, 'Unused', unused.address);
    await owner.openVault();
    await createAliasItem(owner, 'Mine', used.address);
    await member.openVault();
    await createAliasItem(member, 'Theirs', used.address);

    await owner.openFolder(FOLDER);
    await owner.page.getByTitle('Delete folder').click();
    await confirmFolderRemoval(owner, pair.ownerUser.password);
    await expect(owner.page).toHaveURL(/\/items(\?.*)?$/, { timeout: 20000 });

    await used.mail('Still mine');
    await owner.createItem('Unrelated');
    await expect(sendMailRefused(unused)).resolves.toBe(true);
    await used.mail('After a change');
    await openItem(owner, 'Mine', false);
    await expect(owner.page.getByText('Still mine', { exact: true })).toBeVisible();
    await openItem(member, 'Theirs', false);
    await expect(member.page.getByText(/already used by another account/)).toBeVisible();
  });

  test('74.10 should leave an alias in the shared folder when a copy moves out and another item there still uses it', async ({ app, newApp, apiUrl }) => {
    test.slow();
    const alias = newAlias();
    const pair = await openSharingPair(app, newApp, apiUrl);
    const { owner, member } = pair;
    await createSharedFolder(pair, FOLDER);
    await owner.openFolder(FOLDER);
    await createAliasItem(owner, 'Shop', alias.address);
    await openItem(member, 'Shop', true);
    await member.page.goBack();

    await test.step('a member duplicates the item and moves the copy to their personal vault', async () => {
      const cards = member.page.locator('.credential-card', { hasText: 'Shop' });
      await cards.first().click({ button: 'right' });
      await member.page.getByText('Duplicate', { exact: true }).click();
      await expect(cards).toHaveCount(2);
      await moveItem(member, 'Shop', 'No folder', false);
      await alias.mail('For everyone');
    });

    await openItem(owner, 'Shop', true);
    await expect(owner.page.getByText('For everyone', { exact: true })).toBeVisible();
    await openItem(member, 'Shop', false);
    await expect(member.page.locator('#move-alias-here')).toBeVisible();

    await test.step('the alias moves along with the last item that uses it', async () => {
      await owner.openFolder(FOLDER);
      await moveItem(owner, 'Shop', 'No folder', false);
      await alias.mail('Mine now');
      await openItem(owner, 'Shop', false);
      await expect(owner.page.getByText('Mine now', { exact: true })).toBeVisible();
    });
  });
});

/** Whether the server refuses mail for an alias, retried while the change that causes it is pushed. */
async function sendMailRefused(alias: ReturnType<typeof newAlias>): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await alias.mail('Refused?');
    } catch {
      return true;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return false;
}
