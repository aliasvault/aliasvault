import { type FieldPatternEntry, mergeEntries } from '@/utils/formDetector/FieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';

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
 * TOTP field pattern of all supported languages.
 */
export const CombinedTotpFieldPattern: FieldPatternEntry = mergeEntries(...FORM_LANGUAGES.map(language => language.totp.field));

/**
 * Email verification patterns of all supported languages, used to tell an email verification form from a 2FA form by the texts
 * of its links and buttons.
 */
export const CombinedEmailVerificationPatterns: EmailVerificationPatterns = {
  resendCode: FORM_LANGUAGES.flatMap(language => language.totp.emailVerification.resendCode),
  changeEmail: FORM_LANGUAGES.flatMap(language => language.totp.emailVerification.changeEmail),
};
