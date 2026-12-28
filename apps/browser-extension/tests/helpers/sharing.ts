/**
 * Folder sharing steps for the 7x specs.
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };
import { expect } from '@playwright/test';

import { TestClient } from '../fixtures/TestClient';
import { Timeouts } from '../fixtures/waits';

import { createTestUser, setCapability, type TestUser } from './test-api';

/**
 * A folder page of a shared folder: the manifest id twice, where a personal folder has its own id second.
 */
export const SHARED_FOLDER_URL = /\/items\/folder\/([0-9a-f-]{36})\/\1(\?.*)?$/;

/**
 * Two logged-in clients of two accounts that may share folders.
 */
export type SharingPair = {
  owner: TestClient;
  member: TestClient;
  ownerUser: TestUser;
  memberUser: TestUser;
};

/**
 * Register two accounts with the sharing capability and log each in on its own client.
 */
export async function openSharingPair(apiUrl: string): Promise<SharingPair> {
  const [ownerUser, memberUser] = await Promise.all([createTestUser(apiUrl), createTestUser(apiUrl)]);
  await Promise.all([ownerUser, memberUser].map(user => setCapability(apiUrl, user.username, 'vault-sharing', true)));
  const owner = await TestClient.create();
  const member = await TestClient.create();
  await owner.login(apiUrl, ownerUser.username, ownerUser.password);
  await member.login(apiUrl, memberUser.username, memberUser.password);
  return { owner, member, ownerUser, memberUser };
}

/**
 * The viewer's own account fingerprint, shown on the folder sharing settings page.
 */
export async function ownAccountFingerprint(client: TestClient): Promise<string> {
  await client.goToSettings();
  await client.popup.locator('#folder-sharing-settings-button').click();
  const fingerprint = (await client.popup.locator('#own-account-fingerprint').innerText()).trim();
  expect(fingerprint).toMatch(/^\d{4}(-\d{4}){4}$/);
  return fingerprint;
}

/**
 * Open a folder of the vault's top level by its name.
 */
export async function openFolder(client: TestClient, name: string): Promise<void> {
  await client.goToVault();
  await client.popup.locator('[role="listbox"] button', { hasText: name }).click();
  await expect(client.popup).toHaveURL(/\/items\/folder\//);
}

/**
 * Create a login item in a folder and wait until it is pushed.
 */
export async function createItemInFolder(client: TestClient, folderName: string, itemName: string): Promise<void> {
  await openFolder(client, folderName);
  await client.createCredential(itemName, 'user@example.com', 'Password1!');
  await client.waitForServerSync();
}

/**
 * Create a top-level personal folder in the vault. An empty vault shows its empty state without the folder row, so
 * the vault gets an item first.
 */
export async function createFolder(client: TestClient, name: string): Promise<void> {
  await client.goToVault().then((c) => c.createCredential('Personal item', 'personal@example.com', 'Password1!'));
  await client.goToVault();
  await client.popup.getByRole('button', { name: 'New Folder' }).click();
  await client.popup.locator('#folderName').fill(name);
  await client.popup.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(client.popup.locator('[role="listbox"] button', { hasText: name })).toBeVisible({ timeout: Timeouts.MEDIUM });
}

/**
 * Invite someone to a folder with their account fingerprint, which shares the folder, and close the people dialog.
 */
export async function inviteWithFingerprint(owner: TestClient, folderName: string, fingerprint: string, username: string): Promise<void> {
  await openFolder(owner, folderName);
  await owner.popup.locator('#folder-people').click();
  await owner.popup.locator('#invite-someone-new').click();
  await owner.popup.locator('#invite-wizard-fingerprint').fill(fingerprint);
  await owner.popup.locator('#invite-wizard-next').click();
  await expect(owner.popup.locator('#invite-wizard-username')).toHaveText(username, { timeout: Timeouts.LONG });
  await owner.popup.getByRole('checkbox', { name: en.sharing.inviteWizardAccept.replace('{{folder}}', folderName) }).click();
  await owner.popup.locator('#invite-wizard-confirm').click();
  // The wizard closes once the invitation is sent, back in the people dialog.
  await expect(owner.popup.locator(`[data-person="${username}"]`)).toContainText(en.common.invitation, { timeout: Timeouts.LONG });
  await expect(owner.popup.getByText(en.sharing.invitationSent.replace('<bold>{{username}}</bold>', username))).toBeVisible();
  await owner.popup.getByRole('button', { name: 'Close' }).click();
}

/**
 * Sync the vault until the check passes on the vault list: what the other client pushed arrives with a sync.
 */
export async function refreshVaultUntil(client: TestClient, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await client.triggerSync();
    await client.goToVault();
    await check();
  }).toPass({ timeout: 30000 });
}

/**
 * Open the pending invitation in the vault's folder list and accept it with the inviter's account fingerprint.
 */
export async function acceptInvitation(member: TestClient, inviterFingerprint: string): Promise<void> {
  await refreshVaultUntil(member, () => expect(member.popup.locator('[data-invitation]')).toBeVisible({ timeout: 2000 }));
  await member.popup.locator('[data-invitation]').click();
  await member.popup.locator('#inviter-fingerprint').fill(inviterFingerprint);
  await member.popup.locator('#accept-invitation').click();
  await expect(member.popup).toHaveURL(SHARED_FOLDER_URL, { timeout: Timeouts.LONG });
  await expect(member.popup.getByText(en.sharing.invitationAccepted.split('“')[0])).toBeVisible();
}

/**
 * Create a folder for the owner and share it with the member.
 */
export async function createSharedFolder({ owner, member, memberUser }: SharingPair, folderName: string): Promise<void> {
  const memberFingerprint = await ownAccountFingerprint(member);
  const ownerFingerprint = await ownAccountFingerprint(owner);
  await createFolder(owner, folderName);
  await inviteWithFingerprint(owner, folderName, memberFingerprint, memberUser.username);
  await acceptInvitation(member, ownerFingerprint);
}

/**
 * Answer the confirmation and the master password prompt that leaving or deleting a shared folder asks for.
 */
export async function confirmFolderRemoval({ popup }: TestClient, button: string, password: string): Promise<void> {
  const dialog = popup.locator('[aria-modal="true"]').last();
  await dialog.getByRole('button', { name: button, exact: true }).click();
  await popup.locator('[aria-modal="true"] input[type="password"]').fill(password);
  await popup.locator('[aria-modal="true"] input[type="password"]').press('Enter');
}
