import { type FieldPatternEntry, mergeEntries } from '@/utils/formDetector/FieldPatterns';

/*
 * Import translation-based patterns dynamically
 * These patterns are extracted from all i18n translation files
 */
import { TranslationEmailPatterns, TranslationUsernamePatterns, TranslationPasswordPatterns } from './TranslationPatterns';

/**
 * Type for field patterns. These patterns are used to detect individual fields in the form.
 */
export type LoginFieldPatterns = {
    username: FieldPatternEntry;
    firstName: FieldPatternEntry;
    lastName: FieldPatternEntry;
    fullName: FieldPatternEntry;
    email: FieldPatternEntry;
    emailConfirm: FieldPatternEntry;
    password: FieldPatternEntry;
    birthdate: FieldPatternEntry;
    gender: FieldPatternEntry;
    birthDateDay: FieldPatternEntry;
    birthDateMonth: FieldPatternEntry;
    birthDateYear: FieldPatternEntry;
}

/**
 * Type for gender option patterns. These patterns are used to detect individual gender options (radio/select) in the form.
 */
export type GenderOptionPatterns = {
    male: string[];
    female: string[];
    other: string[];
}

/**
 * English field patterns to detect English form fields.
 *
 * Each entry has an `include` list (terms that match the field type) and an
 * optional `exclude` list (terms that veto a match for this field type only).
 * Excludes are matched with whole-word semantics, to narrow broad include terms
 * (e.g. the password entry ignores fields named after a one-time code).
 */
export const EnglishLoginFieldPatterns: LoginFieldPatterns = {
  username: { include: { specific: ['username', 'login', 'identifier', 'user'] }, autocomplete: ['username'], describedByIds: ['username'] },
  fullName: { include: { specific: ['fullname', 'full-name', 'full name'] } },
  firstName: { include: { specific: ['firstname', 'first-name', 'first_name', 'fname', 'name', 'given-name'] } },
  lastName: { include: { specific: ['lastname', 'last-name', 'last_name', 'lname', 'surname', 'family-name'] } },
  email: { include: { specific: ['email', 'mail', 'emailaddress'] }, autocomplete: ['email'], inputType: 'email' },
  emailConfirm: { include: { specific: ['confirm', 'verification', 'repeat', 'retype', 'verify', 'email2'] } },
  password: {
    include: { specific: ['password', 'pwd', 'pass'] },
    autocomplete: ['current-password', 'new-password'],
    inputType: 'password',
    exclude: ['otp', 'totp', 'tfa', '2fa', 'mfa', 'twofa', 'authenticator', 'one-time', 'onetime', 'verification-code', 'verificationcode', 'two-factor', 'second-factor', 'auth-code', 'security-code', 'six-digit']
  },
  birthdate: { include: { specific: ['birthdate', 'birth-date', 'dob', 'date-of-birth'] } },
  gender: { include: { specific: ['gender', 'sex'] } },
  birthDateDay: { include: { specific: ['-day', 'birthdate_d', 'birthdayday', '_day', 'day'] } },
  birthDateMonth: { include: { specific: ['-month', 'birthdate_m', 'birthdaymonth', '_month', 'month'] } },
  birthDateYear: { include: { specific: ['-year', 'birthdate_y', 'birthdayyear', '_year', 'year'] } }
};

/**
 * English gender option patterns.
 */
export const EnglishGenderOptionPatterns: GenderOptionPatterns = {
  male: ['male', 'man', 'm', 'gender1', 'mr', 'mr.'],
  female: ['female', 'woman', 'f', 'gender2', 'mrs', 'mrs.', 'ms', 'ms.'],
  other: ['other', 'diverse', 'non-binary', 'nonbinary', 'non binary', 'custom', 'prefer not', 'unknown', 'gender3']
};

/**
 * Dutch field patterns used to detect Dutch form fields.
 */
export const DutchLoginFieldPatterns: LoginFieldPatterns = {
  username: { include: { specific: ['gebruikersnaam', 'gebruiker', 'login', 'identifier'] } },
  fullName: { include: { specific: ['volledige naam'] } },
  firstName: { include: { specific: ['voornaam', 'naam'] } },
  lastName: { include: { specific: ['achternaam'] } },
  email: { include: { specific: ['e-mailadres', 'e-mail'] } },
  emailConfirm: { include: { specific: ['bevestig', 'herhaal', 'verificatie'] } },
  password: { include: { specific: ['wachtwoord', 'pwd'] } },
  birthdate: { include: { specific: ['geboortedatum', 'geboorte-datum'] } },
  gender: { include: { specific: ['geslacht', 'aanhef'] } },
  birthDateDay: { include: { specific: ['dag'] } },
  birthDateMonth: { include: { specific: ['maand'] } },
  birthDateYear: { include: { specific: ['jaar'] } }
};

/**
 * Dutch gender option patterns
 */
export const DutchGenderOptionPatterns: GenderOptionPatterns = {
  male: ['man', 'mannelijk', 'heer'],
  female: ['vrouw', 'vrouwelijk', 'mevrouw'],
  other: ['anders', 'iets', 'overig', 'onbekend']
};

/**
 * Combined field patterns which includes all supported languages.
 * This includes:
 * - Hardcoded English and Dutch patterns
 * - Translation-based patterns from all supported languages
 */
export const CombinedLoginFieldPatterns: LoginFieldPatterns = {
  username: mergeEntries(EnglishLoginFieldPatterns.username, DutchLoginFieldPatterns.username, { include: { specific: TranslationUsernamePatterns } }),
  fullName: mergeEntries(EnglishLoginFieldPatterns.fullName, DutchLoginFieldPatterns.fullName),
  firstName: mergeEntries(EnglishLoginFieldPatterns.firstName, DutchLoginFieldPatterns.firstName),
  lastName: mergeEntries(EnglishLoginFieldPatterns.lastName, DutchLoginFieldPatterns.lastName),
  /**
   * NOTE: Dutch email patterns should be prioritized over English email patterns due to how
   * the nl-registration-form5.html honeypot field is named. The order of the patterns
   * determine which field is detected. If a pattern entry with higher index is detected, that
   * field will be selected instead of the lower index one.
   *
   * Translation patterns are added last to catch all language variations (e.g., "E-post" in Swedish)
   */
  email: mergeEntries(DutchLoginFieldPatterns.email, EnglishLoginFieldPatterns.email, { include: { specific: TranslationEmailPatterns } }),
  emailConfirm: mergeEntries(EnglishLoginFieldPatterns.emailConfirm, DutchLoginFieldPatterns.emailConfirm),
  password: mergeEntries(EnglishLoginFieldPatterns.password, DutchLoginFieldPatterns.password, { include: { specific: TranslationPasswordPatterns } }),
  birthdate: mergeEntries(EnglishLoginFieldPatterns.birthdate, DutchLoginFieldPatterns.birthdate),
  gender: mergeEntries(EnglishLoginFieldPatterns.gender, DutchLoginFieldPatterns.gender),
  birthDateDay: mergeEntries(EnglishLoginFieldPatterns.birthDateDay, DutchLoginFieldPatterns.birthDateDay),
  birthDateMonth: mergeEntries(EnglishLoginFieldPatterns.birthDateMonth, DutchLoginFieldPatterns.birthDateMonth),
  birthDateYear: mergeEntries(EnglishLoginFieldPatterns.birthDateYear, DutchLoginFieldPatterns.birthDateYear)
};

/**
 * Combined gender option patterns which includes all supported languages.
 */
export const CombinedGenderOptionPatterns: GenderOptionPatterns = {
  male: [...new Set([...EnglishGenderOptionPatterns.male, ...DutchGenderOptionPatterns.male])],
  female: [...new Set([...EnglishGenderOptionPatterns.female, ...DutchGenderOptionPatterns.female])],
  other: [...new Set([...EnglishGenderOptionPatterns.other, ...DutchGenderOptionPatterns.other])]
};
