/**
 * Category 63: Autofill Popup (Requires API + Authentication)
 *
 * These tests verify the autofill popup opens and fills on login pages that are built differently from the plain
 * form in login.html. Each page in tests/fixtures/test-pages models a real-world page structure that once broke
 * autofill; add a page and a test here for every new one.
 *
 * Test scenarios:
 * 1. Login form inside a modal dialog (top layer)
 * 2. Input components that stop focusin from bubbling to the document
 * 3. Popup on field focus turned off: focus only shows the icon, which opens the popup
 * 4. An item hidden from autofill: not suggested, found by search, still hidden after a sync
 * 5. A login created from the popup without a username or password: saving asks first
 * 6. A rich text editor whose iframe body is the saved content: the extension UI stays out of it
 * 7. A page that lays out its html element as a grid: the extension UI does not move the page
 * 8. A login that only shares the root domain, hidden by a login for the exact host: filling it from search offers to add the URL
 * 9. A 2FA modal that closes on a click outside of it: using the popup does not count as one
 */
import type { Page } from '@playwright/test';

import { test, expect, TestClient, openTestPage, isAutofillPopupOpen, waitForAutofillPopupCredentials, ButtonSelectors, FieldSelectors, Timeouts } from '../fixtures';

const PAGE_URL = 'https://example.com/login';
const CREDENTIAL_NAME = 'Example Site Login';
const TWO_STEP_CREDENTIAL_NAME = 'Two-Step Site Login';
const CREDENTIAL_USERNAME = 'user@example.com';
const CREDENTIAL_PASSWORD = 'ExamplePass123!';
const TWO_FACTOR_CREDENTIAL_NAME = 'Two-Factor Site Login';
const TWO_FACTOR_PAGE_URL = 'https://two-factor.example.org/login';
const TWO_FACTOR_SECRET = 'JBSWY3DPEHPK3PXP';
const NO_LOGIN_PAGE_URL = 'https://no-login.example.org/login';

/**
 * Pick the test credential in the open autofill popup.
 */
async function pickCredential(page: Page, credentialName: string = CREDENTIAL_NAME): Promise<void> {
  // The popup only accepts a pick once it has been visible for a while (clickjacking guard); a faster one asks for confirmation.
  await page.waitForTimeout(1000);
  await page.locator('aliasvault-ui .av-credential-item', { hasText: credentialName }).click();
}

test.describe.serial('63. Autofill Popup', () => {
  let client: TestClient;
  let account: { apiUrl: string; username: string; password: string };

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('63.1 should login and create a credential for the test domain', async ({ testUser, apiUrl }) => {
    account = { apiUrl, username: testUser.username, password: testUser.password };
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);

    await client.goToVault().then((c) => c.createCredentialWithUrl(CREDENTIAL_NAME, CREDENTIAL_USERNAME, CREDENTIAL_PASSWORD, PAGE_URL));
    await client.goToVault().then((c) => c.waitForVaultReady());
    await client.verifyCredentialExists(CREDENTIAL_NAME);
  });

  test('63.2 should show and fill from the popup above a modal dialog', async () => {
    const testPage = await openTestPage(client.context, PAGE_URL, 'login-dialog.html');
    const usernameInput = testPage.locator('input#identifier');

    await usernameInput.click();
    expect(await waitForAutofillPopupCredentials(testPage)).toContain(CREDENTIAL_NAME);

    // The popup must be the topmost element at its own position, not hidden behind the dialog.
    const popupOnTop = await testPage.evaluate(() => {
      const ui = document.querySelector('aliasvault-ui');
      const popup = ui?.shadowRoot?.querySelector('#aliasvault-credential-popup');
      if (!ui || !popup) {
        return false;
      }
      const rect = popup.getBoundingClientRect();
      return document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) === ui;
    });
    expect(popupOnTop).toBe(true);

    // A real click must reach the popup (the page outside a modal dialog is inert) and fill the field.
    await pickCredential(testPage);
    await expect(usernameInput).toHaveValue(CREDENTIAL_USERNAME);

    await testPage.screenshot({ path: 'tests/screenshots/63.2-modal-dialog.png' });
    await testPage.close();
  });

  test('63.3 should show and fill from the popup when the input component stops focusin from bubbling', async () => {
    const testPage = await openTestPage(client.context, PAGE_URL, 'login-components.html');
    const usernameInput = testPage.locator('x-text-field.username input');
    const passwordInput = testPage.locator('x-text-field.password input');

    // Record whether focusin reaches a bubbling document listener, to prove the page keeps it from doing so.
    await testPage.evaluate(() => {
      document.documentElement.dataset.focusinReachedDocument = 'false';
      document.addEventListener('focusin', () => {
        document.documentElement.dataset.focusinReachedDocument = 'true';
      });
    });

    await usernameInput.click();
    expect(await waitForAutofillPopupCredentials(testPage)).toContain(CREDENTIAL_NAME);
    expect(await testPage.evaluate(() => document.documentElement.dataset.focusinReachedDocument)).toBe('false');

    await pickCredential(testPage);
    await expect(usernameInput).toHaveValue(CREDENTIAL_USERNAME);
    await expect(passwordInput).toHaveValue(CREDENTIAL_PASSWORD);

    await testPage.screenshot({ path: 'tests/screenshots/63.3-focusin-stop-propagation.png' });
    await testPage.close();
  });

  test('63.4 should only show the icon on focus when the popup on focus is turned off, and open the popup from the icon', async () => {
    await setPopupOnFocus(client, false);
    const testPage = await openTestPage(client.context, PAGE_URL);
    const usernameInput = testPage.locator('input#username');

    await usernameInput.click();
    const icon = testPage.locator('aliasvault-ui .av-input-icon');
    await icon.waitFor({ state: 'visible' });

    // The popup would open right after the icon shows; give it the time to prove it stays closed.
    await testPage.waitForTimeout(1000);
    expect(await isAutofillPopupOpen(testPage)).toBe(false);

    await icon.click();
    expect(await waitForAutofillPopupCredentials(testPage)).toContain(CREDENTIAL_NAME);

    await pickCredential(testPage);
    await expect(usernameInput).toHaveValue(CREDENTIAL_USERNAME);

    await testPage.screenshot({ path: 'tests/screenshots/63.4-popup-from-icon-only.png' });
    await testPage.close();
    await setPopupOnFocus(client, true);
  });

  test('63.5 should leave an item hidden from autofill out of the suggestions, find it by searching, and keep it hidden after a sync', async () => {
    await client.goToVault().then((c) => c.clickCredential(CREDENTIAL_NAME)).then((c) => c.openEditForm());
    await client.popup.locator('#item-advanced-options').click();
    await client.popup.locator('#item-show-in-autofill').click();
    await client.popup.keyboard.press('Escape');
    await client.saveCredential();
    await expect(client.popup.locator('#item-autofill-hidden')).toBeVisible();
    await client.waitForServerSync();

    // 63.4 just filled this login, and a pick made in the last minute is offered again on purpose (multi-step logins).
    await client.popup.evaluate(() => chrome.storage.session.remove('aliasvault_recently_selected_item'));

    const testPage = await openTestPage(client.context, PAGE_URL);
    const usernameInput = testPage.locator('input#username');
    await usernameInput.click();
    expect(await waitForAutofillPopupCredentials(testPage)).not.toContain(CREDENTIAL_NAME);

    await testPage.locator('aliasvault-ui #aliasvault-search-input').fill('Example');
    await expect.poll(() => waitForAutofillPopupCredentials(testPage)).toContain(CREDENTIAL_NAME);
    await pickCredential(testPage);
    await expect(usernameInput).toHaveValue(CREDENTIAL_USERNAME);
    await testPage.close();

    // A fresh login reads the item back from the server, so the setting must have survived the round trip.
    const secondClient = await TestClient.create();
    try {
      await secondClient.login(account.apiUrl, account.username, account.password);
      await secondClient.goToVault().then((c) => c.clickCredential(CREDENTIAL_NAME));
      await expect(secondClient.popup.locator('#item-autofill-hidden')).toBeVisible();
    } finally {
      await secondClient.cleanup();
    }
  });

  test('63.6 should ask before saving a login without a username or password created from the autofill popup', async () => {
    const testPage = await openTestPage(client.context, NO_LOGIN_PAGE_URL);
    await testPage.locator('input#username').click();
    await waitForAutofillPopupCredentials(testPage);

    // The popup only accepts a click once it has been visible for a while (clickjacking guard).
    await testPage.waitForTimeout(1000);
    const [createWindow] = await Promise.all([
      client.context.waitForEvent('page'),
      testPage.locator('aliasvault-ui #aliasvault-credential-popup .av-button-primary').click(),
    ]);

    // The window starts with the name and URL of the page only.
    const nameInput = createWindow.locator(FieldSelectors.ITEM_NAME);
    await expect(nameInput).not.toHaveValue('', { timeout: Timeouts.LONG });
    const itemName = await nameInput.inputValue();

    // Cancel keeps the window open to add a login.
    await createWindow.click(ButtonSelectors.SAVE);
    await createWindow.locator('#save-without-login-cancel').waitFor({ state: 'visible' });
    await createWindow.screenshot({ path: 'tests/screenshots/63.6-save-without-login-dialog.png' });
    await createWindow.locator('#save-without-login-cancel').click();
    await expect(createWindow.locator('#save-without-login-confirm')).toBeHidden();
    expect(createWindow.isClosed()).toBe(false);

    // Saving anyway stores the item and closes the window.
    await createWindow.click(ButtonSelectors.SAVE);
    await Promise.all([createWindow.waitForEvent('close'), createWindow.locator('#save-without-login-confirm').click()]);

    await client.triggerSync();
    await client.goToVault().then((c) => c.waitForVaultReady());
    await client.verifyCredentialExists(itemName);

    // As the dialog said, autofill leaves it out.
    await testPage.reload();
    await testPage.locator('input#username').click();
    expect(await waitForAutofillPopupCredentials(testPage)).not.toContain(itemName);

    await testPage.screenshot({ path: 'tests/screenshots/63.6-no-login-item-not-suggested.png' });
    await testPage.close();
  });

  test('63.7 should keep the popup open when clicking the already focused field of a second step', async () => {
    await client.goToVault().then((c) => c.createCredentialWithUrl(TWO_STEP_CREDENTIAL_NAME, CREDENTIAL_USERNAME, CREDENTIAL_PASSWORD, PAGE_URL));
    await client.goToVault().then((c) => c.waitForVaultReady());

    const testPage = await openTestPage(client.context, PAGE_URL, 'login-two-step.html');
    const identifierInput = testPage.locator('input#identifier-field');

    await identifierInput.click();
    expect(await waitForAutofillPopupCredentials(testPage)).toContain(TWO_STEP_CREDENTIAL_NAME);

    // Enter submits the email step while the first field's popup is open, like a keyboard-driven sign-in flow.
    await identifierInput.press('Enter');
    const passwordInput = testPage.locator('input#password-field');
    await expect(passwordInput).toBeFocused();
    expect(await waitForAutofillPopupCredentials(testPage)).toContain(TWO_STEP_CREDENTIAL_NAME);

    // The password field was focused programmatically, so clicking it fires no new focus event; its popup must stay open.
    await passwordInput.click();
    expect(await isAutofillPopupOpen(testPage)).toBe(true);

    await pickCredential(testPage, TWO_STEP_CREDENTIAL_NAME);
    await expect(passwordInput).toHaveValue(CREDENTIAL_PASSWORD);

    await testPage.screenshot({ path: 'tests/screenshots/63.7-two-step-focused-field.png' });
    await testPage.close();
  });

  test('63.8 should keep the extension UI out of the content of a rich text editor', async () => {
    const testPage = await openTestPage(client.context, PAGE_URL, 'rich-text-editor.html');
    const editorFrame = testPage.frameLocator('iframe#editor');
    const editorBody = editorFrame.locator('body[contenteditable]');

    // The content script also runs in the editor frame, where everything inside the body is saved as content.
    await editorFrame.locator('aliasvault-ui').waitFor({ state: 'attached' });
    await editorBody.press('End');
    await editorBody.pressSequentially(' edited');
    expect(await editorBody.innerHTML()).toBe('<p>First paragraph edited</p>');

    await testPage.screenshot({ path: 'tests/screenshots/63.8-rich-text-editor.png' });
    await testPage.close();
  });

  test('63.9 should not move a page that lays out its html element as a grid', async () => {
    const testPage = await openTestPage(client.context, PAGE_URL);
    await testPage.addStyleTag({ content: 'html { display: grid; height: 100%; place-items: center; } body { min-height: 0; }' });
    const usernameInput = testPage.locator('input#username');

    const positionWithUi = await usernameInput.boundingBox();
    await testPage.evaluate(() => {
      const ui = document.querySelector('aliasvault-ui')!;
      ui.remove();
      (window as unknown as { removedUi: Element }).removedUi = ui;
    });
    expect(positionWithUi).toEqual(await usernameInput.boundingBox());

    // Put the UI back: the popup must open right below the field.
    await testPage.evaluate(() => document.body.after((window as unknown as { removedUi: Element }).removedUi));
    await usernameInput.click();
    await waitForAutofillPopupCredentials(testPage);
    const popupBox = await testPage.locator('aliasvault-ui #aliasvault-credential-popup').boundingBox();
    expect(Math.abs(popupBox!.x - positionWithUi!.x)).toBeLessThan(2);
    expect(Math.abs(popupBox!.y - (positionWithUi!.y + positionWithUi!.height))).toBeLessThan(10);

    await testPage.screenshot({ path: 'tests/screenshots/63.9-html-grid.png' });
    await testPage.close();
  });

  test('63.10 should offer to add the URL to a searched login that a better match keeps out of the suggestions', async () => {
    const pageUrl = 'https://mail.nas.example.net/login';
    const outrankedName = 'Outranked Mail Login';
    const outrankedUsername = 'outranked@example.net';
    await client.goToVault().then((c) => c.createCredentialWithUrl(outrankedName, outrankedUsername, CREDENTIAL_PASSWORD, 'https://mail.example.net'));
    await client.goToVault().then((c) => c.createCredentialWithUrl('Exact Host Login', 'exact@example.net', CREDENTIAL_PASSWORD, pageUrl));
    await client.goToVault().then((c) => c.waitForVaultReady());

    const testPage = await openTestPage(client.context, pageUrl);
    const usernameInput = testPage.locator('input#username');
    await usernameInput.click();
    const suggestions = await waitForAutofillPopupCredentials(testPage);
    expect(suggestions).toContain('Exact Host Login');
    expect(suggestions).not.toContain(outrankedName);

    await testPage.locator('aliasvault-ui #aliasvault-search-input').fill('Outranked');
    await expect.poll(() => waitForAutofillPopupCredentials(testPage)).toContain(outrankedName);
    const [safetyCheck] = await Promise.all([client.context.waitForEvent('page'), pickCredential(testPage, outrankedName)]);
    const linkButton = safetyCheck.getByRole('button', { name: 'Link and fill' });
    await linkButton.waitFor({ state: 'visible' });

    // The window ignores a click right after it opens.
    await safetyCheck.waitForTimeout(1000);
    await safetyCheck.screenshot({ path: 'tests/screenshots/63.10-offer-link.png' });
    await Promise.all([safetyCheck.waitForEvent('close'), linkButton.click()]);
    await expect(usernameInput).toHaveValue(outrankedUsername);

    // Without the recent pick, the added URL alone must bring the login back.
    await client.popup.evaluate(() => chrome.storage.session.remove('aliasvault_recently_selected_item'));
    await testPage.reload();
    await usernameInput.click();
    expect(await waitForAutofillPopupCredentials(testPage)).toContain(outrankedName);
    await testPage.close();
  });

  test('63.11 should keep a 2FA modal that closes on an outside click open while using the popup', async () => {
    await client.goToVault().then((c) => c.createCredentialWithUrl(TWO_FACTOR_CREDENTIAL_NAME, CREDENTIAL_USERNAME, CREDENTIAL_PASSWORD, TWO_FACTOR_PAGE_URL));
    await client.goToVault().then((c) => c.clickCredential(TWO_FACTOR_CREDENTIAL_NAME)).then((c) => c.openEditForm());
    await client.popup.locator(ButtonSelectors.ADD_FIELD_MENU).click();
    await client.popup.getByRole('button', { name: 'Two-factor authentication' }).click();
    await client.popup.fill('input#totp-secret', TWO_FACTOR_SECRET);
    await client.popup.press('input#totp-secret', 'Enter');
    await expect(client.popup.locator('input#totp-secret')).toBeHidden();
    await client.saveCredential();
    await client.popup.locator(ButtonSelectors.EDIT_ITEM).waitFor({ state: 'visible' });

    const testPage = await openTestPage(client.context, TWO_FACTOR_PAGE_URL, 'two-factor-modal.html');
    const codeInput = testPage.locator('input#mfa-code');
    const closedBy = (): Promise<string | undefined> => testPage.evaluate(() => document.documentElement.dataset.closedBy);

    await codeInput.click();
    // The rows are added once their codes are generated, shortly after the popup opens.
    await expect.poll(() => waitForAutofillPopupCredentials(testPage)).toContain(TWO_FACTOR_CREDENTIAL_NAME);

    await pickCredential(testPage, TWO_FACTOR_CREDENTIAL_NAME);
    expect(await closedBy()).toBeUndefined();
    await expect(codeInput).toHaveValue(/^\d{6}$/);
    await testPage.screenshot({ path: 'tests/screenshots/63.11-two-factor-modal.png' });

    // Clicking the search field does not close it either.
    await testPage.reload();
    await codeInput.click();
    await testPage.locator('aliasvault-ui #aliasvault-search-input').click();
    expect(await closedBy()).toBeUndefined();

    // A real outside click still closes the modal.
    await testPage.mouse.click(5, 5);
    expect(await closedBy()).toBeDefined();
    await testPage.close();
  });
});

/**
 * Turn the autofill popup on field focus on or off.
 */
async function setPopupOnFocus(client: TestClient, enabled: boolean): Promise<void> {
  await client.popup.evaluate((value) => chrome.storage.local.set({ aliasvault_autofill_popup_on_focus: value }), enabled);
}
