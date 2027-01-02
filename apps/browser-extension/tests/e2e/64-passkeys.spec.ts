/**
 * Category 64: Passkeys (Requires API + Authentication)
 *
 * These tests run navigator.credentials.create and get on a page and answer them in the AliasVault window. The test
 * browser has no authenticator of its own, so a request that reaches the browser never returns a credential.
 */
import type { Page } from '@playwright/test';

import { test, expect, TestClient, openTestPage } from '../fixtures';

const SITE = 'https://passkey-test-domain.com/login';

/** The time limit in milliseconds that the test site sends with its requests. */
const SITE_TIMEOUT = 60000;

/** The result of a request on the page: the credential as JSON with the values to compare it to, or the error name. */
type PasskeyResult = { json?: any; rawId?: string; attachment?: string; extensions?: any; error?: string };

/**
 * Start a passkey request on the page without waiting for it; `abort` is exposed as window.abortPasskey.
 */
async function startRequest(page: Page, type: 'create' | 'get', extensions: Record<string, unknown> = {}, rpId?: string): Promise<void> {
  await page.evaluate(({ type, extensions, rpId, SITE_TIMEOUT }) => {
    const controller = new AbortController();
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const withPrf = { ...extensions, prf: { eval: { first: new Uint8Array(32).fill(7) } } } as AuthenticationExtensionsClientInputs;
    const request = type === 'create'
      ? navigator.credentials.create({
        signal: controller.signal,
        publicKey: {
          challenge,
          timeout: SITE_TIMEOUT,
          rp: { id: rpId, name: 'Passkey test' },
          user: { id: new Uint8Array([1, 2, 3, 4]), name: 'passkey@example.com', displayName: 'Passkey user' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          extensions: withPrf
        }
      })
      : navigator.credentials.get({ signal: controller.signal, publicKey: { challenge, timeout: SITE_TIMEOUT, extensions: withPrf } });

    const toBase64Url = (buffer: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    Object.assign(window, {
      abortPasskey: () => controller.abort(),
      passkeyResult: request.then((credential) => {
        const publicKeyCredential = credential as PublicKeyCredential;
        const results = publicKeyCredential.getClientExtensionResults() as any;
        return {
          json: JSON.parse(JSON.stringify(publicKeyCredential)),
          rawId: toBase64Url(publicKeyCredential.rawId),
          attachment: publicKeyCredential.authenticatorAttachment,
          extensions: { ...results, prf: { ...results.prf, results: { first: toBase64Url(results.prf.results.first) } } }
        };
      }, (error) => ({ error: error.name }))
    });
  }, { type, extensions, rpId, SITE_TIMEOUT });
}

/**
 * Wait for the outcome of the request started last.
 */
function getResult(page: Page): Promise<PasskeyResult> {
  return page.evaluate(() => (window as any).passkeyResult);
}

/**
 * Make the timeouts of `from` milliseconds on the page fire after `to` milliseconds.
 */
async function shortenTimeout(page: Page, from: number, to: number): Promise<void> {
  await page.evaluate(({ from, to }) => {
    const originalSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((handler: () => void, delay?: number) => originalSetTimeout(handler, delay === from ? to : delay)) as typeof window.setTimeout;
  }, { from, to });
}

test.describe.serial('64. Passkeys', () => {
  let client: TestClient;
  let created: PasskeyResult;

  test.afterAll(async () => {
    await client?.cleanup();
  });

  test('64.1 should create a passkey that the site can read as JSON', async ({ testUser, apiUrl }) => {
    client = await TestClient.create();
    await client.login(apiUrl, testUser.username, testUser.password);
    const page = await openTestPage(client.context, SITE);

    const windowOpened = client.context.waitForEvent('page');
    await startRequest(page, 'create', { credProps: true });
    const passkeyWindow = await windowOpened;
    await passkeyWindow.getByRole('button', { name: 'Create Passkey' }).click();

    created = await getResult(page);
    const { json, rawId, attachment, extensions } = created;
    expect(attachment).toBe('cross-platform');
    expect(json).toMatchObject({ id: rawId, rawId, type: 'public-key', authenticatorAttachment: 'cross-platform', response: { transports: ['internal', 'hybrid'], publicKeyAlgorithm: -7 } });
    for (const field of ['clientDataJSON', 'attestationObject', 'authenticatorData', 'publicKey']) {
      expect(json.response[field]).toMatch(/^[\w-]+$/);
    }
    expect(extensions.credProps).toEqual({ rk: true });
    expect(json.clientExtensionResults).toEqual(extensions);

    await page.close();
  });

  test('64.2 should sign in with a passkey that the site can read as JSON', async () => {
    const page = await openTestPage(client.context, SITE);

    const windowOpened = client.context.waitForEvent('page');
    await startRequest(page, 'get');
    const passkeyWindow = await windowOpened;
    await passkeyWindow.getByText('Passkey user').click();

    const { json, rawId, extensions } = await getResult(page);
    expect(json).toMatchObject({ id: rawId, rawId, type: 'public-key', authenticatorAttachment: 'cross-platform', response: { userHandle: 'AQIDBA' } });
    for (const field of ['clientDataJSON', 'authenticatorData', 'signature']) {
      expect(json.response[field]).toMatch(/^[\w-]+$/);
    }
    expect(json.clientExtensionResults).toEqual(extensions);

    // The same PRF salt gives the same output as when the passkey was created.
    expect(extensions.prf.results).toEqual(created.extensions.prf.results);

    await page.close();
  });

  test('64.3 should keep waiting for the user after the pickup timeout', async () => {
    const page = await openTestPage(client.context, 'https://passkey-slow-domain.com/login');

    await shortenTimeout(page, 30000, 1000);

    const windowOpened = client.context.waitForEvent('page');
    await startRequest(page, 'create');
    const passkeyWindow = await windowOpened;
    const createButton = passkeyWindow.getByRole('button', { name: 'Create Passkey' });
    await createButton.waitFor();
    await page.waitForTimeout(2000);
    await createButton.click();

    expect((await getResult(page)).json?.type).toBe('public-key');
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

  for (const [number, type] of [['64.5', 'create'], ['64.6', 'get']] as const) {
    test(`${number} should close the window when the site aborts a ${type} request`, async () => {
      const page = await openTestPage(client.context, SITE);

      const windowOpened = client.context.waitForEvent('page');
      await startRequest(page, type);
      const passkeyWindow = await windowOpened;
      await passkeyWindow.getByRole('button', { name: 'Cancel' }).waitFor();

      const windowClosed = passkeyWindow.waitForEvent('close', { timeout: 5000 });
      await page.evaluate(() => (window as any).abortPasskey());
      await windowClosed;
      expect(await getResult(page)).toEqual({ error: 'AbortError' });

      // A site typically starts over right after an abort, which must open the window again.
      const windowReopened = client.context.waitForEvent('page');
      await startRequest(page, type);
      await (await windowReopened).getByRole('button', { name: 'Cancel' }).click();
      expect(await getResult(page)).toEqual({ error: 'NotAllowedError' });

      await page.close();
    });
  }

  test('64.7 should not open the window for a request the site aborts while it is being validated', async () => {
    const page = await openTestPage(client.context, SITE);

    // An RP ID of another domain is validated with a fetch, which takes two seconds here.
    await client.context.serviceWorkers()[0].evaluate((origin) => {
      const originalFetch = self.fetch.bind(self);
      self.fetch = async (input, init) => {
        if (!String(input).includes('/.well-known/webauthn')) {
          return originalFetch(input, init);
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
        return new Response(JSON.stringify({ origins: [origin] }), { headers: { 'content-type': 'application/json' } });
      };
    }, new URL(SITE).origin);

    let windowCount = 0;
    client.context.on('page', () => windowCount++);
    await startRequest(page, 'create', {}, 'passkey-related-domain.com');
    await page.waitForTimeout(500);
    await page.evaluate(() => (window as any).abortPasskey());
    await page.waitForTimeout(3000);
    expect(windowCount).toBe(0);

    // The same request does open the window when the site does not abort it.
    await startRequest(page, 'create', {}, 'passkey-related-domain.com');
    await expect.poll(() => windowCount).toBe(1);

    await page.close();
  });

  for (const [number, type] of [['64.8', 'create'], ['64.9', 'get']] as const) {
    test(`${number} should close the window when the time limit of the site passes for a ${type} request`, async () => {
      const page = await openTestPage(client.context, SITE);
      await shortenTimeout(page, SITE_TIMEOUT, 3000);

      const windowOpened = client.context.waitForEvent('page');
      await startRequest(page, type);
      const passkeyWindow = await windowOpened;
      await passkeyWindow.waitForEvent('close', { timeout: 8000 });
      expect(await getResult(page)).toEqual({ error: 'NotAllowedError' });

      await page.close();
    });
  }
});
