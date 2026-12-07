import { combineFieldWords, type FieldPatternEntry, type FieldSignals, mergeEntries, uniqueWords } from '@/utils/formDetector/FieldPatterns';
import { CombinedPersonFieldPatterns, type PersonFieldKey } from '@/utils/formDetector/identity/IdentityFieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';

import { TranslationEmailPatterns, TranslationPasswordPatterns, TranslationUsernamePatterns } from './TranslationPatterns';

/**
 * The credential fields of a login or registration form.
 */
export type LoginFieldKey = 'username' | 'email' | 'emailConfirm' | 'password';

/**
 * Type for field patterns. These patterns are used to detect individual fields in the form: its credential fields and its person fields.
 */
export type LoginFieldPatterns = Record<LoginFieldKey | PersonFieldKey, FieldPatternEntry>;

/** The language-neutral signals of the login fields that have them. */
const LOGIN_FIELD_SIGNALS: Partial<Record<LoginFieldKey, FieldSignals>> = {
  username: { autocomplete: ['username'], describedByIds: ['username'] },
  email: { autocomplete: ['email'], inputType: 'email' },
  password: { autocomplete: ['current-password', 'new-password'], inputType: 'password' },
};

/** The login field patterns of the form languages, before the app's own translations are added. */
const languageFieldPatterns = combineFieldWords(FORM_LANGUAGES.map(language => language.login.fields), LOGIN_FIELD_SIGNALS);

/**
 * Login field patterns of all supported languages. The username, email and password terms also hold the app's own translations
 * of those words in every language it ships (core/i18n), added last.
 */
export const CombinedLoginFieldPatterns: LoginFieldPatterns = {
  ...languageFieldPatterns,
  ...CombinedPersonFieldPatterns,
  username: mergeEntries(languageFieldPatterns.username, { include: { specific: TranslationUsernamePatterns } }),
  email: mergeEntries(languageFieldPatterns.email, { include: { specific: TranslationEmailPatterns } }),
  password: mergeEntries(languageFieldPatterns.password, { include: { specific: TranslationPasswordPatterns } }),
};

/**
 * Words of all supported languages in the id or class of the element that holds a login form inside a dialog.
 */
export const CombinedLoginContainerHints: string[] = uniqueWords(FORM_LANGUAGES.flatMap(language => language.login.containerHints));

/**
 * Exact names or ids (lowercase) of an input that holds the username, in all supported languages.
 */
export const CombinedUsernameInputNames: string[] = uniqueWords(FORM_LANGUAGES.flatMap(language => language.login.usernameInputNames));
