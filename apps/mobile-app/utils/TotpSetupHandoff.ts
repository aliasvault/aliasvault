import { OTPAUTH_URI_PREFIX, parseOtpAuthUri, resolveTotpEntry, type OtpAuthUri } from '@aliasvault/client/items/OtpAuthUri';

/** A link that arrived and waits for the setup screen to open. */
let pendingSetup: OtpAuthUri | null = null;

/** The code the open setup screens work on. */
let activeSetup: OtpAuthUri | null = null;

/**
 * Hands a 2FA setup link to the setup screens through memory instead of route params, because the link carries the secret.
 */
export const TotpSetupHandoff = {
  /**
   * Whether a URL is a 2FA setup link, valid or not.
   */
  isSetupLink(url: string): boolean {
    return url.trim().toLowerCase().startsWith(OTPAUTH_URI_PREFIX);
  },

  /**
   * Store the code of a setup link for the setup screen. False when the link holds no usable TOTP code or secret.
   */
  set(url: string): boolean {
    pendingSetup = resolveTotpEntry(url, '') ? parseOtpAuthUri(url) : null;
    return pendingSetup !== null;
  },

  /**
   * Start a setup with the pending code. The code stays available to the setup screens until `close`.
   */
  open(): OtpAuthUri | null {
    activeSetup = pendingSetup;
    pendingSetup = null;
    return activeSetup;
  },

  /**
   * The code of the setup that is open.
   */
  active(): OtpAuthUri | null {
    return activeSetup;
  },

  /**
   * End the setup and forget its code.
   */
  close(): void {
    activeSetup = null;
  },
};
