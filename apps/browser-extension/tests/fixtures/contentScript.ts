/**
 * Helpers for E2E tests of the content script: serving the pages in fixtures/test-pages and reading its UI on them.
 * Reading the UI requires E2E test mode (open shadow DOM).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import type { BrowserContext, Page } from '@playwright/test';

import { Timeouts } from './waits';

const TEST_PAGES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'test-pages');

/**
 * Open a new page that gets a file from fixtures/test-pages for every URL on the host of `url`, and go to `url`.
 */
export async function openTestPage(context: BrowserContext, url: string, fileName: string = 'login.html'): Promise<Page> {
  const html = fs.readFileSync(path.join(TEST_PAGES_DIR, fileName), 'utf-8');
  const page = await context.newPage();
  await page.route(`${new URL(url).origin}/**`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await gotoTestPage(page, url);
  return page;
}

/**
 * Go to `url` and wait until the content script has mounted its UI, so it listens for focus and form submits.
 */
export async function gotoTestPage(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.locator('aliasvault-ui').waitFor({ state: 'attached' });
}

/**
 * Whether the autofill popup is open, including while it is still loading.
 */
export async function isAutofillPopupOpen(page: Page): Promise<boolean> {
  return page.evaluate(() => document.querySelector('aliasvault-ui')?.shadowRoot?.querySelector('#aliasvault-credential-popup') != null);
}

/**
 * Wait until the autofill popup has opened and loaded, and get the credential names it shows.
 */
export async function waitForAutofillPopupCredentials(page: Page, timeout: number = Timeouts.MEDIUM): Promise<string[]> {
  const names = await page.waitForFunction(() => {
    const popup = document.querySelector('aliasvault-ui')?.shadowRoot?.querySelector('#aliasvault-credential-popup');
    if (!popup || popup.querySelector('.av-loading-container')) {
      return null;
    }
    return Array.from(popup.querySelectorAll('.av-credential-item .av-service-name')).map(el => el.textContent?.trim() ?? '');
  }, undefined, { timeout });
  return (await names.jsonValue()) ?? [];
}
