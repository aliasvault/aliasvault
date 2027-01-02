/**
 * Category 64: Passkeys (Requires API + Authentication)
 *
 * These tests run navigator.credentials.create and get on a page and answer them in the AliasVault window. The test
 * browser has no authenticator of its own, so a request that reaches the browser never returns a credential.
 */
import type { Page } from '@playwright/test';

import { test, expect, TestClient, openTestPage } from '../fixtures';

const SITE = 'https://passkey-test-domain.com/login';

/** The result of a request on the page: what the site reads from the credential, or the error name. */
type PasskeyResult = { id?: string; rawId?: string; type?: string; userHandle?: string; prf?: string; error?: string };

/**
 * Start a passkey request on the page without waiting for it.
 */
async function startRequest(page: Page, type: 'create' | 'get'): Promise<void> {
  await page.evaluate((type) => {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const extensions = { prf: { eval: { first: new Uint8Array(32).fill(7) } } } as AuthenticationExtensionsClientInputs;
    const request = type === 'create'
      ? navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'Passkey test' },
          user: { id: new Uint8Array([1, 2, 3, 4]), name: 'passkey@example.com', displayName: 'Passkey user' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          extensions
        }
      })
      : navigator.credentials.get({ publicKey: { challenge, extensions } });

    const toBase64Url = (buffer: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    Object.assign(window, {
      passkeyResult: request.then((credential) => {
        const publicKeyCredential = credential as PublicKeyCredential;
        const { userHandle } = publicKeyCredential.response as AuthenticatorAssertionResponse;
        return {
          id: publicKeyCredential.id,
          rawId: toBase64Url(publicKeyCredential.rawId),
          type: publicKeyCredential.type,
          userHandle: userHandle ? toBase64Url(userHandle) : undefined,
          prf: toBase64Url((publicKeyCredential.getClientExtensionResults() as any).prf.results.first)
        };
      }, (error) => ({ error: error.name }))
    });
  }, type);
}

/**
 * Wait for the outcome of the request started last.
 */
function getResult(page: Page): Promise<PasskeyResult> {
  return page.evaluate(() => (window as any).passkeyResult);
}

test.describe.serial('64. Passkeys', () => {
  let client: TestClient;
  let created: PasskeyResult;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('64.1 should create a passkey', async ({ testUser, apiUrl }) => {
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);
    const page = await openTestPage(client.context, SITE);

    const windowOpened = client.context.waitForEvent('page');
    await startRequest(page, 'create');
    const passkeyWindow = await windowOpened;
    await passkeyWindow.getByRole('button', { name: 'Create Passkey' }).click();

    created = await getResult(page);
    expect(created).toMatchObject({ id: expect.any(String), rawId: created.id, type: 'public-key' });

    await page.close();
  });

  test('64.2 should sign in with the created passkey', async () => {
    const page = await openTestPage(client.context, SITE);

    const windowOpened = client.context.waitForEvent('page');
    await startRequest(page, 'get');
    const passkeyWindow = await windowOpened;
    await passkeyWindow.getByText('Passkey user').click();

    // The same PRF salt gives the same output as when the passkey was created.
    expect(await getResult(page)).toEqual({ ...created, userHandle: 'AQIDBA' });

    await page.close();
  });

  test('64.3 should keep waiting for the user after the pickup timeout', async () => {
    const page = await openTestPage(client.context, 'https://passkey-slow-domain.com/login');

    // Shorten the 30 second pickup timeout of the page script.
    await page.evaluate(() => {
      const originalSetTimeout = window.setTimeout.bind(window);
      window.setTimeout = ((handler: () => void, delay?: number) => originalSetTimeout(handler, delay === 30000 ? 1000 : delay)) as typeof window.setTimeout;
    });

    const windowOpened = client.context.waitForEvent('page');
    await startRequest(page, 'create');
    const passkeyWindow = await windowOpened;
    const createButton = passkeyWindow.getByRole('button', { name: 'Create Passkey' });
    await createButton.waitFor();
    await page.waitForTimeout(2000);
    await createButton.click();

    expect((await getResult(page)).type).toBe('public-key');
    await page.close();
  });

  test('64.4 should hand a request from a cross-origin iframe to the browser right away', async () => {
    const page = await openTestPage(client.context, SITE);
    await page.route('https://passkey-frame-domain.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Frame</title>' }));
    await page.evaluate(() => {
      const frame = document.createElement('iframe');
      frame.src = 'https://passkey-frame-domain.com/';
      document.body.append(frame);
      return new Promise((resolve) => frame.addEventListener('load', resolve));
    });

    const outcome = await page.frame({ url: /passkey-frame-domain/ })!.evaluate(() => Promise.race([
      navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32) } }).then(() => 'credential', (error) => error.name),
      new Promise((resolve) => setTimeout(() => resolve('still waiting'), 5000))
    ]));
    expect(outcome).toBe('NotAllowedError');

    await page.close();
  });
});
