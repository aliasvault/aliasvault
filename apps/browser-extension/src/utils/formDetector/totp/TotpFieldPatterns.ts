import { type FieldPatternEntry, mergeEntries } from '@/utils/formDetector/FieldPatterns';

/**
 * Type for email verification context patterns. These patterns are used to detect if a form
 * is for email verification (not TOTP/2FA). Each pattern should detect common phrases
 * found in email verification flows (specifically in links/buttons).
 */
export type EmailVerificationPatterns = {
    resendCode: RegExp[];
    changeEmail: RegExp[];
}

/**
 * English TOTP field pattern. The exclude list holds whole-word terms that veto a match
 * (e.g. the broad "token" would otherwise match "test-tokenfield" widgets).
 */
export const EnglishTotpFieldPattern: FieldPatternEntry = {
  include: {
    // specific: strong terms that can clearly identify a TOTP field on their own.
    specific: ['totp', 'otp', 'one-time', 'onetime', 'six-digit', 'digit-code', 'authenticator', 'authentication', '2fa', 'twofa', 'two-factor', 'mfa', 'security-code', 'auth-code', 'pin-code', 'pincode', 'google_code', 'verification-code', 'verificationcode', 'tfa', 'tfacode', 'second-factor', 'one time password'],
    /*
     * generic: terms too weak to match on their own (can create false positives), but can be used for additional context matching.
     */
    generic: ['token', 'code', 'passcode']
  },
  // exclude: whole-word terms that if found negate the TOTP match.
  exclude: ['test', 'password', 'pwd']
};

/**
 * Dutch TOTP field pattern.
 */
export const DutchTotpFieldPattern: FieldPatternEntry = {
  include: { specific: ['verificatiecode', 'eenmalig', 'authenticatie', 'tweefactor', 'beveiligingscode'] },
  exclude: ['wachtwoord']
};

/**
 * TOTP field pattern of all supported languages.
 */
export const CombinedTotpFieldPattern: FieldPatternEntry = mergeEntries(EnglishTotpFieldPattern, DutchTotpFieldPattern);

/**
 * English email verification patterns. These are used to detect email verification forms
 * (not TOTP/2FA forms) by analyzing link/button text in the form context.
 */
export const EnglishEmailVerificationPatterns: EmailVerificationPatterns = {
  resendCode: [
    /resend/i,
    /re-send/i,
    /send\s+again/i,
    /send\s+code\s+again/i
  ],
  changeEmail: [
    /different\s+email/i,
    /change\s+email/i,
    /update\s+email/i,
    /use\s+another\s+email/i
  ]
};

/**
 * Dutch email verification patterns. These are used to detect email verification forms
 * (not TOTP/2FA forms) by analyzing link/button text in the form context.
 */
export const DutchEmailVerificationPatterns: EmailVerificationPatterns = {
  resendCode: [
    /opnieuw\s+verzenden/i,
    /verstuur\s+opnieuw/i,
    /code\s+opnieuw/i,
    /opnieuw\s+versturen/i
  ],
  changeEmail: [
    /ander\s+e-?mail/i,
    /wijzig\s+e-?mail/i,
    /e-?mail\s+wijzigen/i,
    /ander\s+e-?mailadres/i
  ]
};

/**
 * Combined email verification patterns from all supported languages. These are used to detect
 * email verification forms (not TOTP/2FA forms) by analyzing link/button text in the form context.
 */
export const CombinedEmailVerificationPatterns: EmailVerificationPatterns = {
  resendCode: [
    ...EnglishEmailVerificationPatterns.resendCode,
    ...DutchEmailVerificationPatterns.resendCode
  ],
  changeEmail: [
    ...EnglishEmailVerificationPatterns.changeEmail,
    ...DutchEmailVerificationPatterns.changeEmail
  ]
};
