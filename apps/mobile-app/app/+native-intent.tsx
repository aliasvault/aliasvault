import { TotpSetupHandoff } from '@/utils/TotpSetupHandoff';

/**
 * Rewrite a 2FA setup link (`otpauth://`) opened while the app runs to the in-app action that handles it.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (!TotpSetupHandoff.isSetupLink(path)) {
    return path;
  }

  TotpSetupHandoff.set(path);
  return '/open/totp-setup';
}
