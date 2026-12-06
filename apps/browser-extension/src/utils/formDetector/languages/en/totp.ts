import type { TotpFormWords } from '../FormLanguage';

/**
 * English words of 2FA code forms.
 */
export const totp: TotpFormWords = {
  field: {
    include: {
      // Strong terms that identify a 2FA field on their own.
      specific: [
        'totp', 'otp', 'one-time', 'onetime', 'six-digit', 'digit-code', 'authenticator', 'authentication', '2fa', 'twofa', 'two-factor', 'mfa',
        'security-code', 'auth-code', 'pin-code', 'pincode', 'google_code', 'verification-code', 'verificationcode', 'tfa', 'tfacode',
        'second-factor', 'one time password',
      ],
      // Terms too weak to match on their own, only used together with other context.
      generic: ['token', 'code', 'passcode'],
    },
    // "test" keeps "test-tokenfield" widgets from matching "token".
    exclude: ['test', 'password', 'pwd'],
  },

  emailVerification: {
    resendCode: [/resend/i, /re-send/i, /send\s+again/i, /send\s+code\s+again/i],
    changeEmail: [/different\s+email/i, /change\s+email/i, /update\s+email/i, /use\s+another\s+email/i],
  },
};
