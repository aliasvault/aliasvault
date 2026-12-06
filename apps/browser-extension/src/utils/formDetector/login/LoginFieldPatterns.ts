import { combineFieldWords, type FieldPatternEntry, type FieldSignals, mergeEntries, uniqueWords } from '@/utils/formDetector/FieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';

import { TranslationEmailPatterns, TranslationPasswordPatterns, TranslationUsernamePatterns } from './TranslationPatterns';

/**
 * The login and identity fields of a login or registration form.
 */
export type LoginFieldKey = 'username' | 'firstName' | 'lastName' | 'fullName' | 'email' | 'emailConfirm' | 'password' | 'birthdate' | 'gender'
  | 'birthDateDay' | 'birthDateMonth' | 'birthDateYear';

/**
 * Type for field patterns. These patterns are used to detect individual fields in the form.
 */
export type LoginFieldPatterns = Record<LoginFieldKey, FieldPatternEntry>;

/**
 * Type for gender option patterns. These patterns are used to detect individual gender options (radio/select) in the form.
 */
export type GenderOptionPatterns = {
    male: string[];
    female: string[];
    other: string[];
}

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
  username: mergeEntries(languageFieldPatterns.username, { include: { specific: TranslationUsernamePatterns } }),
  email: mergeEntries(languageFieldPatterns.email, { include: { specific: TranslationEmailPatterns } }),
  password: mergeEntries(languageFieldPatterns.password, { include: { specific: TranslationPasswordPatterns } }),
};

/**
 * Gender option patterns of all supported languages.
 */
export const CombinedGenderOptionPatterns: GenderOptionPatterns = {
  male: uniqueWords(FORM_LANGUAGES.flatMap(language => language.login.genderOptions.male)),
  female: uniqueWords(FORM_LANGUAGES.flatMap(language => language.login.genderOptions.female)),
  other: uniqueWords(FORM_LANGUAGES.flatMap(language => language.login.genderOptions.other)),
};

/**
 * Words of all supported languages in the id or class of the element that holds a login form inside a dialog.
 */
export const CombinedLoginContainerHints: string[] = uniqueWords(FORM_LANGUAGES.flatMap(language => language.login.containerHints));

/**
 * Exact names or ids (lowercase) of an input that holds the username, in all supported languages.
 */
export const CombinedUsernameInputNames: string[] = uniqueWords(FORM_LANGUAGES.flatMap(language => language.login.usernameInputNames));
