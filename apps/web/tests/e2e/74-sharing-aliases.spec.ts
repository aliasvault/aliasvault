/**
 * Category 74: Folder sharing, email aliases of items that move into or out of a shared folder (requires API and SMTP service)
 */
import { test, expect } from '../fixtures';
import { createSharedFolder, openSharingPair, refreshVaultUntil } from '../helpers/sharing';
import { requireSmtp, sendMail } from '../helpers/smtp';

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

test.describe('74. Sharing: email aliases', () => {
  test.beforeAll(requireSmtp);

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
    await owner.page.locator('.credential-card', { hasText: 'Old' }).click({ button: 'right' });
    await owner.page.locator('#item-menu-delete').click();
    await owner.page.getByRole('button', { name: "Yes, I'm sure" }).click();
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
