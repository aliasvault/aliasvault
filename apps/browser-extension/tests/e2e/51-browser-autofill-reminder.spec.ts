/**
 * Category 51: Browser autofill reminder (Requires API + Authentication)
 *
 * A fresh profile has not granted the optional privacy permission, so the extension asks to turn off Chrome's
 * built-in autofill: a "1" badge on the Settings tab and the Autofill Settings row, and a card on that page.
 * Turning it off opens Chrome's permission prompt, which Playwright cannot answer, so these tests cover the reminder
 * and its dismissal only.
 */
import type { Page } from '@playwright/test';

import { test, expect, TestClient, Timeouts } from '../fixtures';

/**
 * Whether the reminder is stored as dismissed; a hidden badge alone can also mean the check has not finished yet.
 */
function isReminderDismissed(popup: Page): Promise<boolean> {
  return popup.evaluate(async () => (await chrome.storage.local.get('aliasvault_browser_autofill_reminder_dismissed')).aliasvault_browser_autofill_reminder_dismissed === true);
}

test.describe.serial('51. Browser autofill reminder', () => {
  let client: TestClient;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('51.1 should show the reminder badge on the settings tab after login', async ({ testUser, apiUrl }) => {
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);

    expect(await isReminderDismissed(client.popup)).toBe(false);
    await expect(client.popup.locator('#nav-settings').getByText('1', { exact: true })).toBeVisible({ timeout: Timeouts.MEDIUM });
    await client.screenshot('51.1-settings-tab-badge.png');
  });

  test('51.2 should show the reminder badge on the autofill settings row', async () => {
    await client.goToSettings();

    await expect(client.popup.locator('#autofill-settings-button').getByText('1', { exact: true })).toBeVisible();
    await client.screenshot('51.2-autofill-row-badge.png');
  });

  test('51.3 should show the reminder card and the browser autofill switch as on', async () => {
    const { popup } = client;
    await popup.locator('#autofill-settings-button').click();

    const reminder = popup.locator('#browser-autofill-reminder');
    await expect(reminder).toBeVisible();
    await expect(reminder.getByText('Chrome built-in autofill')).toBeVisible();
    await expect(reminder.getByRole('button', { name: 'Turn off', exact: true })).toBeVisible();
    await expect(popup.locator('#browser-autofill-switch')).toHaveAttribute('aria-checked', 'true');
    await client.screenshot('51.3-reminder-card.png');
  });

  test('51.4 should hide the reminder and both badges on dismiss', async () => {
    const { popup } = client;
    await popup.locator('#browser-autofill-reminder').getByRole('button', { name: 'Dismiss', exact: true }).click();

    await expect(popup.locator('#browser-autofill-reminder')).toBeHidden();
    await expect(popup.locator('#nav-settings').getByText('1', { exact: true })).toBeHidden();
    await expect(popup.locator('#browser-autofill-switch')).toHaveAttribute('aria-checked', 'true');
    expect(await isReminderDismissed(popup)).toBe(true);

    await client.goToSettings();
    await expect(popup.locator('#autofill-settings-button').getByText('1', { exact: true })).toBeHidden();
    await client.screenshot('51.4-reminder-dismissed.png');
  });

  test('51.5 should keep the reminder dismissed after reopening the popup', async () => {
    const { popup } = client;
    await popup.reload();
    await client.waitForVaultOpen();

    expect(await isReminderDismissed(popup)).toBe(true);
    await expect(popup.locator('#nav-settings').getByText('1', { exact: true })).toBeHidden();
  });
});
