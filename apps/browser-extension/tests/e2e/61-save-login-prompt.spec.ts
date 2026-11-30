/**
 * Category 61: Save Login Prompt (Requires API + Authentication)
 *
 * These tests verify the save login prompt functionality that appears when
 * users submit login forms on arbitrary websites.
 *
 * Test scenarios:
 * 1. Prompt appears after submitting login form
 * 2. Clicking "Save" adds the credential to the vault
 * 3. Clicking dismiss (X) does not add the credential
 * 4. Clicking "Never for this site" blocks future prompts for that domain
 * 5. A rejected login, where the form stays on the page, does not prompt
 * 6. An unanswered prompt comes back on the next page of the same site
 * 7. A changed password for a saved login offers to update it
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import type { Page } from '@playwright/test';

import { test, expect, TestClient } from '../fixtures';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Path to the test login page HTML fixture
 */
const TEST_PAGE_PATH = path.join(__dirname, '..', 'fixtures', 'test-pages', 'login.html');
const TEST_PAGE_HTML = fs.readFileSync(TEST_PAGE_PATH, 'utf-8');

/**
 * Helper to setup route interception to serve our test login page for a given domain.
 */
async function setupTestPageRoute(page: Page, domain: string): Promise<void> {
  await page.route(`https://${domain}/**`, (route) => {
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: TEST_PAGE_HTML,
    });
  });
}

/**
 * Helper to check if the save prompt is visible in the shadow DOM.
 */
async function isSavePromptVisible(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    // Check both possible shadow root containers
    const savePromptUI = document.querySelector('aliasvault-save-prompt');
    if (savePromptUI && savePromptUI.shadowRoot) {
      const prompt = savePromptUI.shadowRoot.querySelector('.av-save-prompt--visible');
      if (prompt) {
        return true;
      }
    }

    const mainUI = document.querySelector('aliasvault-ui');
    if (mainUI && mainUI.shadowRoot) {
      const prompt = mainUI.shadowRoot.querySelector('.av-save-prompt--visible');
      if (prompt) {
        return true;
      }
    }

    return false;
  });
}

/**
 * Helper to wait for save prompt to appear.
 */
async function waitForSavePrompt(page: Page, timeout: number = 10000): Promise<void> {
  const startTime = Date.now();
  while (Date.now() - startTime < timeout) {
    if (await isSavePromptVisible(page)) {
      // Give it a moment to fully render
      await page.waitForTimeout(100);
      return;
    }
    await page.waitForTimeout(200);
  }

  throw new Error(`Save prompt did not appear within ${timeout}ms`);
}

/**
 * Helper to click a button in the save prompt.
 */
async function clickSavePromptButton(page: Page, buttonClass: string): Promise<void> {
  await page.evaluate((btnClass) => {
    // Check both possible shadow root containers
    const containers = [
      document.querySelector('aliasvault-save-prompt'),
      document.querySelector('aliasvault-ui'),
    ];

    for (const container of containers) {
      if (container && container.shadowRoot) {
        const button = container.shadowRoot.querySelector(btnClass) as HTMLButtonElement;
        if (button) {
          button.click();
          return;
        }
      }
    }
    throw new Error(`Button ${btnClass} not found in save prompt`);
  }, buttonClass);
}

/**
 * Helper to fill the service name input in the save prompt.
 */
async function fillServiceName(page: Page, serviceName: string): Promise<void> {
  await page.evaluate((name) => {
    const containers = [
      document.querySelector('aliasvault-save-prompt'),
      document.querySelector('aliasvault-ui'),
    ];

    for (const container of containers) {
      if (container && container.shadowRoot) {
        const input = container.shadowRoot.querySelector('.av-save-prompt__service-input') as HTMLInputElement;
        if (input) {
          // Clear and set value, then dispatch events to ensure React/JS picks up the change
          input.focus();
          input.value = name;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
      }
    }
    throw new Error('Service name input not found in save prompt');
  }, serviceName);
}

/**
 * Helper to check if the autofill credential popup is open.
 * Requires E2E test mode (open shadow DOM); reports false when the shadow root is closed.
 */
async function isAutofillPopupOpen(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const ui = document.querySelector('aliasvault-ui');
    return ui?.shadowRoot?.querySelector('#aliasvault-credential-popup') != null;
  });
}

/**
 * Helper to dismiss the autofill credential popup, which is anchored under the password field and
 * covers the submit button while it is open.
 *
 * Focusing an input opens the popup asynchronously, so a single outside click can land before the
 * popup exists: its outside-click handler then finds nothing to close and the popup shows up right
 * afterwards. Click outside until it is gone and stays gone.
 */
async function dismissAutofillPopup(page: Page, timeout: number = 10000): Promise<void> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    // Click on the form title, which sits safely above the input fields.
    await page.click('h1');

    // Give any in-flight popup open time to land before concluding it is dismissed.
    await page.waitForTimeout(300);
    if (!await isAutofillPopupOpen(page)) {
      return;
    }
  }

  throw new Error(`Autofill popup stayed open after ${timeout}ms and would block the submit button`);
}

/**
 * Helper to submit the login form on the test page.
 * Waits for the content script to initialize before filling and submitting.
 */
async function submitLoginForm(page: Page, username: string, password: string): Promise<void> {
  // Wait for the content script to initialize (it has a 750ms delay + some buffer)
  await page.waitForTimeout(1000);

  await page.fill('input#username', username);
  await page.fill('input#password', password);

  // Dismiss the autofill popup so it cannot swallow the click meant for the submit button.
  await dismissAutofillPopup(page);

  // Click the submit button - this triggers the LoginDetector's button click handler
  await page.click('button[type="submit"]');

  // The test page removes the form 500ms after the click; the prompt follows once the form has stayed away.
  await page.waitForTimeout(300);
}

/**
 * Helper to read the title of the visible save prompt.
 */
async function getSavePromptTitle(page: Page): Promise<string> {
  return page.evaluate(() => document.querySelector('aliasvault-save-prompt')?.shadowRoot?.querySelector('.av-save-prompt__title')?.textContent ?? '');
}

/**
 * Helper to enable the login save feature.
 */
async function enableLoginSaveFeature(client: TestClient): Promise<void> {
  await client.popup.evaluate(() => {
    return new Promise<void>((resolve) => {
      chrome.storage.local.set({ loginSaveEnabled: true }, () => {
        resolve();
      });
    });
  });
}

/**
 * Helper to clear blocked domains list.
 */
async function clearBlockedDomains(client: TestClient): Promise<void> {
  await client.popup.evaluate(() => {
    return new Promise<void>((resolve) => {
      chrome.storage.local.remove('loginSaveBlockedDomains', () => {
        resolve();
      });
    });
  });
}

/**
 * Helper to get the blocked domains list.
 */
async function getBlockedDomains(client: TestClient): Promise<string[]> {
  return client.popup.evaluate(() => {
    return new Promise<string[]>((resolve) => {
      chrome.storage.local.get('loginSaveBlockedDomains', (result) => {
        resolve(result.loginSaveBlockedDomains || []);
      });
    });
  });
}

test.describe.serial('61. Save Login Prompt', () => {
  let client: TestClient;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('61.1 should login, enable save feature, and verify prompt appears on form submit', async ({ testUser, apiUrl }) => {
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);

    // Enable the login save feature
    await enableLoginSaveFeature(client);

    // Clear any blocked domains from previous test runs
    await clearBlockedDomains(client);

    // Create a test page on a domain
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, 'save-test-domain.com');
    await testPage.goto('https://save-test-domain.com/login');
    await testPage.waitForLoadState('networkidle');

    // Submit the login form
    await submitLoginForm(testPage, 'testuser@example.com', 'TestPassword123!');

    // Wait for the save prompt to appear
    await waitForSavePrompt(testPage);

    // Verify the prompt is visible
    const promptVisible = await isSavePromptVisible(testPage);
    expect(promptVisible).toBe(true);

    await testPage.screenshot({ path: 'tests/screenshots/61.1-save-prompt-visible.png' });

    // Dismiss the prompt for now (we'll test save functionality in next test)
    await clickSavePromptButton(testPage, '.av-save-prompt__btn--dismiss');

    await testPage.close();
  });

  test('61.2 should save credential to vault when clicking Save', async () => {
    // Create a test page on a new domain
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, 'save-credential-test.com');
    await testPage.goto('https://save-credential-test.com/login');
    await testPage.waitForLoadState('networkidle');

    // Submit the login form
    const testUsername = 'savetest@example.com';
    const testPassword = 'SaveTestPass123!';
    await submitLoginForm(testPage, testUsername, testPassword);

    // Wait for the save prompt to appear
    await waitForSavePrompt(testPage);

    // Verify prompt is actually visible before proceeding
    const promptVisibleBeforeSave = await isSavePromptVisible(testPage);
    expect(promptVisibleBeforeSave).toBe(true);

    await testPage.screenshot({ path: 'tests/screenshots/61.2-prompt-visible.png' });

    // Fill in a custom service name
    const serviceName = 'Save Credential Test Site';
    await fillServiceName(testPage, serviceName);

    await testPage.screenshot({ path: 'tests/screenshots/61.2-before-save.png' });

    // Click the Save button
    await clickSavePromptButton(testPage, '.av-save-prompt__btn--save');

    // Wait for the credential to be saved and synced
    await testPage.waitForTimeout(2000);

    await testPage.screenshot({ path: 'tests/screenshots/61.2-after-save.png' });

    // Trigger a sync to ensure the vault is up to date
    await client.triggerSync();

    // Verify the credential was added to the vault
    await client.goToVault().then(c => c.waitForVaultReady());

    await client.verifyCredentialExists(serviceName);

    await client.screenshot('61.2-credential-saved-in-vault.png');

    await testPage.close();
  });

  test('61.3 should NOT save credential when clicking Dismiss', async () => {
    // Get the current vault item count
    await client.goToVault().then(c => c.waitForVaultReady());
    const initialItemCount = await client.popup.locator('ul#items-list > li').count();

    // Create a test page on a new domain
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, 'dismiss-test-domain.com');
    await testPage.goto('https://dismiss-test-domain.com/login');
    await testPage.waitForLoadState('networkidle');

    // Submit the login form
    await submitLoginForm(testPage, 'dismisstest@example.com', 'DismissTestPass123!');

    // Wait for the save prompt to appear
    await waitForSavePrompt(testPage);

    await testPage.screenshot({ path: 'tests/screenshots/61.3-prompt-before-dismiss.png' });

    // Click the Dismiss button (X icon)
    await clickSavePromptButton(testPage, '.av-save-prompt__btn--dismiss');

    // Wait to ensure the dismiss action completes
    await testPage.waitForTimeout(500);

    // Verify the prompt is no longer visible
    const promptStillVisible = await isSavePromptVisible(testPage);
    expect(promptStillVisible).toBe(false);

    // Verify no new credential was added to the vault
    await client.goToVault().then(c => c.waitForVaultReady());
    const finalItemCount = await client.popup.locator('ul#items-list > li').count();
    expect(finalItemCount).toBe(initialItemCount);

    await client.screenshot('61.3-vault-unchanged-after-dismiss.png');

    await testPage.close();
  });

  test('61.4 should block future prompts when clicking Never for this site', async () => {
    // Create a test page on a specific domain
    const blockedDomain = 'never-save-domain.com';
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, blockedDomain);
    await testPage.goto(`https://${blockedDomain}/login`);
    await testPage.waitForLoadState('networkidle');

    // Submit the login form
    await submitLoginForm(testPage, 'neveruser@example.com', 'NeverSavePass123!');

    // Wait for the save prompt to appear
    await waitForSavePrompt(testPage);

    await testPage.screenshot({ path: 'tests/screenshots/61.4-prompt-before-never.png' });

    // Click the "Never for this site" button
    await clickSavePromptButton(testPage, '.av-save-prompt__btn--never');

    // Wait to ensure the action completes
    await testPage.waitForTimeout(500);

    // Verify the prompt is no longer visible
    const promptStillVisible = await isSavePromptVisible(testPage);
    expect(promptStillVisible).toBe(false);

    // Verify the domain was added to the blocked list
    const blockedDomains = await getBlockedDomains(client);
    expect(blockedDomains).toContain(blockedDomain);

    await testPage.screenshot({ path: 'tests/screenshots/61.4-prompt-dismissed.png' });

    // Now try submitting the form again on the same domain
    // First, refresh the page to get a clean state
    await testPage.goto(`https://${blockedDomain}/login`);
    await testPage.waitForLoadState('networkidle');

    // Submit the form again with different credentials
    await submitLoginForm(testPage, 'anotheruser@example.com', 'AnotherPass123!');

    // Wait a bit to see if the prompt would appear
    await testPage.waitForTimeout(3000);

    // Verify the prompt does NOT appear this time
    const promptAppearedAgain = await isSavePromptVisible(testPage);
    expect(promptAppearedAgain).toBe(false);

    await testPage.screenshot({ path: 'tests/screenshots/61.4-no-prompt-on-blocked-domain.png' });

    await testPage.close();
  });

  test('61.5 should show prompt on new domain even after blocking another', async () => {
    // Verify that blocking one domain doesn't affect other domains
    const newDomain = 'new-unblocked-domain.com';
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, newDomain);
    await testPage.goto(`https://${newDomain}/login`);
    await testPage.waitForLoadState('networkidle');

    // Submit the login form
    await submitLoginForm(testPage, 'newuser@example.com', 'NewDomainPass123!');

    // Wait for the save prompt to appear
    await waitForSavePrompt(testPage);

    // Verify the prompt is visible (this domain is not blocked)
    const promptVisible = await isSavePromptVisible(testPage);
    expect(promptVisible).toBe(true);

    await testPage.screenshot({ path: 'tests/screenshots/61.5-prompt-on-unblocked-domain.png' });

    // Clean up - dismiss the prompt
    await clickSavePromptButton(testPage, '.av-save-prompt__btn--dismiss');

    await testPage.close();
  });

  test('61.6 should NOT show prompt when the login is rejected and the form stays', async () => {
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, 'rejected-login-domain.com');
    await testPage.goto('https://rejected-login-domain.com/login');
    await testPage.waitForLoadState('networkidle');

    await submitLoginForm(testPage, 'rejected@example.com', 'wrong-password');

    // Longer than the time a successful login takes to prompt.
    await testPage.waitForTimeout(5000);
    expect(await isSavePromptVisible(testPage)).toBe(false);

    await testPage.close();
  });

  test('61.7 should show the unanswered prompt again on the next page of the site', async () => {
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, 'persist-prompt-domain.com');
    await testPage.goto('https://persist-prompt-domain.com/login');
    await testPage.waitForLoadState('networkidle');

    await submitLoginForm(testPage, 'persist@example.com', 'PersistPassword123!');
    await waitForSavePrompt(testPage);

    // A full page load on the same site, without a login form.
    await testPage.goto('https://persist-prompt-domain.com/home?signed-in');
    await waitForSavePrompt(testPage);

    // Dismissing ends it: the next page load shows nothing.
    await clickSavePromptButton(testPage, '.av-save-prompt__btn--dismiss');
    await testPage.goto('https://persist-prompt-domain.com/account?signed-in');
    await testPage.waitForTimeout(3000);
    expect(await isSavePromptVisible(testPage)).toBe(false);

    await testPage.close();
  });

  test('61.8 should offer to update the password of a saved login', async () => {
    const testPage = await client.context.newPage();
    await setupTestPageRoute(testPage, 'update-password-domain.com');
    await testPage.goto('https://update-password-domain.com/login');
    await testPage.waitForLoadState('networkidle');

    await submitLoginForm(testPage, 'update@example.com', 'FirstPassword123!');
    await waitForSavePrompt(testPage);
    const saveTitle = await getSavePromptTitle(testPage);
    await clickSavePromptButton(testPage, '.av-save-prompt__btn--save');
    await testPage.waitForTimeout(2000);

    // The same login again does not prompt.
    await testPage.goto('https://update-password-domain.com/login');
    await testPage.waitForLoadState('networkidle');
    await submitLoginForm(testPage, 'update@example.com', 'FirstPassword123!');
    await testPage.waitForTimeout(5000);
    expect(await isSavePromptVisible(testPage)).toBe(false);

    // The same login with another password offers an update.
    await testPage.goto('https://update-password-domain.com/login');
    await testPage.waitForLoadState('networkidle');
    await submitLoginForm(testPage, 'update@example.com', 'SecondPassword123!');
    await waitForSavePrompt(testPage);
    expect(await getSavePromptTitle(testPage)).not.toBe(saveTitle);

    await clickSavePromptButton(testPage, '.av-save-prompt__btn--save');
    await testPage.close();
  });
});
