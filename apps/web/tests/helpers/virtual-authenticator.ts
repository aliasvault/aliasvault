import type { Page } from '@playwright/test';

/**
 * Attach a virtual security key with PRF support to the page (Chromium DevTools protocol). It answers every WebAuthn
 * prompt at once, with user verification.
 * @param page - The page whose WebAuthn requests the key answers
 */
export async function addVirtualAuthenticator(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('WebAuthn.enable');
  await session.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'usb', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true },
  });
}
