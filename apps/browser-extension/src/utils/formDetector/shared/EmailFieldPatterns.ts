import { type FieldPatternEntry, mergeEntries } from '@/utils/formDetector/FieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';

import { TranslationEmailPatterns } from './TranslationPatterns';

/**
 * The email and email confirmation fields, which login, registration and address forms share.
 */
export type EmailFieldKey = 'email' | 'emailConfirm';

/**
 * Email field patterns of all supported languages. The email terms also hold the app's own translations of "email".
 */
export const CombinedEmailFieldPatterns: Record<EmailFieldKey, FieldPatternEntry> = {
  email: mergeEntries(...FORM_LANGUAGES.map(language => language.login.fields.email), {
    include: { specific: TranslationEmailPatterns },
    autocomplete: ['email'],
    inputType: 'email',
  }),
  emailConfirm: mergeEntries(...FORM_LANGUAGES.map(language => language.login.fields.emailConfirm)),
};
