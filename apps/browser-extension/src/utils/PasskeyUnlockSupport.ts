/**
 * Whether the extension offers passkey login and unlock. 
 * - Chromium: works and lets an extension page use a passkey of the server's web domain; 
 * - Firefox: shipped partial support in version 150, but returned no PRF output in testing on macOS, so its disabled.
 * - Safari: does not support passkey login and unlock.
 */
export const PASSKEY_UNLOCK_SUPPORTED = import.meta.env.CHROME || import.meta.env.EDGE;
