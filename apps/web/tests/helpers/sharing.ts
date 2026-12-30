/**
 * Folder sharing steps for the 7x specs.
 */
import en from '@aliasvault/i18n/locales/en.json' with { type: 'json' };
import { expect } from '@playwright/test';

import { createTestUser, setCapability, type TestUser } from './test-api';

import type { WebApp } from '../fixtures/WebApp';

/**
 * A folder page of a shared folder: the manifest id twice, where a personal folder has its own id second.
 */
export const SHARED_FOLDER_URL = /\/items\/folder\/([0-9a-f-]{36})\/\1(\?.*)?$/;

/**
 * Two logged-in clients of two accounts that may share folders.
 */
export type SharingPair = {
  owner: WebApp;
  member: WebApp;
  ownerUser: TestUser;
  memberUser: TestUser;
};

/**
 * Register two accounts with the sharing capability and log each in on its own client.
 */
export async function openSharingPair(owner: WebApp, newApp: () => Promise<WebApp>, apiUrl: string): Promise<SharingPair> {
  const [ownerUser, memberUser] = await Promise.all([createTestUser(apiUrl), createTestUser(apiUrl)]);
  await Promise.all([ownerUser, memberUser].map(user => setCapability(apiUrl, user.username, 'folder-sharing', true)));
  const member = await newApp();
  await Promise.all([owner.login(ownerUser.username, ownerUser.password), member.login(memberUser.username, memberUser.password)]);
  return { owner, member, ownerUser, memberUser };
}

/**
 * The viewer's own account fingerprint, shown on the folder sharing settings page.
 */
export async function ownAccountFingerprint(app: WebApp): Promise<string> {
  await app.openSettingsPage('Folder sharing');
  const fingerprint = (await app.page.locator('#own-account-fingerprint').innerText()).trim();
  expect(fingerprint).toMatch(/^\d{4}(-\d{4}){4}$/);
  return fingerprint;
}

/**
 * Create a top-level personal folder in the vault and open it.
 */
export async function createFolder(app: WebApp, name: string): Promise<void> {
  await app.openVault();
  await app.page.locator('#new-folder-button').click();
  await app.page.locator('#folder-name').fill(name);
  await app.page.locator('#folder-name').press('Enter');
  await app.openFolder(name);
}

/** Tick that the person being invited gets full access to the folder. */
export async function acceptInviteAccess({ page }: WebApp, folderName: string): Promise<void> {
  await page.getByRole('checkbox', { name: en.sharing.inviteWizardAccept.replace('{{folder}}', folderName) }).click();
}

/** Tick that everyone in the shared folder gets full access to what is in it. */
export async function acceptFullAccess({ page }: WebApp, folderName: string): Promise<void> {
  await page.getByRole('checkbox', { name: en.sharing.acceptFullAccess.replace('{{folder}}', folderName) }).click();
}

/**
 * Invite someone to a folder with their account fingerprint, which shares the folder, and close the people dialog.
 */
export async function inviteWithFingerprint(owner: WebApp, folderName: string, fingerprint: string, username: string): Promise<void> {
  await owner.openFolder(folderName);
  await owner.page.locator('#folder-people').click();
  await owner.page.locator('#invite-someone-new').click();
  await owner.page.locator('#invite-wizard-fingerprint').fill(fingerprint);
  await owner.page.locator('#invite-wizard-next').click();
  await expect(owner.page.locator('#invite-wizard-username')).toHaveText(username);
  await acceptInviteAccess(owner, folderName);
  await owner.page.locator('#invite-wizard-confirm').click();
  // The wizard closes once the invitation is sent, back in the people dialog.
  await expect(owner.page.locator(`[data-person="${username}"]`)).toContainText(en.common.invited, { timeout: 10000 });
  await expect(owner.page.getByText(en.sharing.invitationSent)).toBeVisible();
  await owner.page.getByRole('button', { name: 'Close' }).click();
}

/**
 * Invite someone verified before to a folder, which shares the folder, and close the people dialog.
 */
export async function inviteVerifiedPerson(owner: WebApp, folderName: string, username: string): Promise<void> {
  await owner.openFolder(folderName);
  await owner.page.locator('#folder-people').click();
  await owner.page.locator('#invite-someone-new').click();
  await owner.page.locator(`[data-person-option="${username}"]`).click();
  await owner.page.locator('#invite-wizard-next').click();
  await acceptInviteAccess(owner, folderName);
  await owner.page.locator('#invite-wizard-confirm').click();
  await expect(owner.page.locator(`[data-person="${username}"]`)).toContainText(en.common.invited, { timeout: 10000 });
  await owner.page.getByRole('button', { name: 'Close' }).click();
}

/**
 * Refresh the vault list until the check passes: what the other client pushed arrives with a sync.
 */
export async function refreshVaultUntil(app: WebApp, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await app.openVault();
    await app.page.getByRole('button', { name: 'Refresh' }).click();
    await check();
  }).toPass({ timeout: 30000 });
}

/**
 * Open the pending invitation in the vault's folder list and accept it with the inviter's account fingerprint.
 */
export async function acceptInvitation(member: WebApp, inviterFingerprint: string): Promise<void> {
  await refreshVaultUntil(member, () => expect(member.page.locator('[data-invitation]')).toBeVisible({ timeout: 2000 }));
  await member.page.locator('[data-invitation]').click();
  await member.page.locator('#inviter-fingerprint').fill(inviterFingerprint);
  await member.page.locator('#accept-invitation').click();
  await expect(member.page).toHaveURL(SHARED_FOLDER_URL);
  await expect(member.page.getByText(en.sharing.invitationAccepted.split('“')[0])).toBeVisible();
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
export async function confirmFolderRemoval(app: WebApp, password: string): Promise<void> {
  const { page } = app;
  await page.locator('#confirmButton').click();
  await confirmWithPassword(app, password);
}

/** Enter the master password in the open prompt. */
export async function confirmWithPassword({ page }: WebApp, password: string): Promise<void> {
  await page.locator('input[type="password"]').fill(password);
  await page.locator('input[type="password"]').press('Enter');
}
