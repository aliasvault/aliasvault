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
    // "test" and "tokenfield" keep tag input widgets from matching "token"; a postal or ZIP code is no 2FA "code".
    exclude: [
      'test', 'tokenfield', 'password', 'pwd', 'postcode', 'post code', 'post-code', 'post_code', 'postal code', 'postal-code', 'postal_code',
      'postalcode', 'zip code', 'zip-code', 'zip_code', 'zipcode',
    ],
  },

  emailVerification: {
    resendCode: [/resend/i, /re-send/i, /send\s+again/i, /send\s+code\s+again/i],
    changeEmail: [/different\s+email/i, /change\s+email/i, /update\s+email/i, /use\s+another\s+email/i],
  },
};
