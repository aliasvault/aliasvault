/**
 * Routes representing the pre-vault auth flow (entry, init, login, unlock).
 * Treated specially by routing logic.
 */
export const AUTH_FLOW_PATHS: readonly string[] = [
  '/',
  '/reinitialize',
  '/login',
  '/unlock',
];

/**
 * Routes of the windows the background opens for one request which handle a locked vault themselves.
 */
export const DEDICATED_WINDOW_PATHS: readonly string[] = [
  '/autofill/passkey-create',
  '/autofill/passkey-authenticate',
  '/autofill/login-confirm',
  '/autofill/card',
];

/**
 * Navigation state for a page opened from a dedicated window: it goes back to the window after a save, and is not
 * restored on the next popup open.
 */
export const FROM_DEDICATED_WINDOW_STATE = { fromDedicatedWindow: true } as const;

/**
 * Whether the page was opened from a dedicated window (see {@link FROM_DEDICATED_WINDOW_STATE}).
 */
export function isFromDedicatedWindow(state: unknown): boolean {
  return (state as { fromDedicatedWindow?: boolean } | null)?.fromDedicatedWindow === true;
}
