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
    totp: FieldPatternEntry;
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
 * Type for email verification context patterns. These patterns are used to detect if a form
 * is for email verification (not TOTP/2FA). Each pattern should detect common phrases
 * found in email verification flows (specifically in links/buttons).
 */
export type EmailVerificationPatterns = {
    resendCode: RegExp[];
    changeEmail: RegExp[];
}

/**
 * English field patterns to detect English form fields.
 *
 * Each entry has an `include` list (terms that match the field type) and an
 * optional `exclude` list (terms that veto a match for this field type only).
 * Excludes are matched with whole-word semantics — useful for narrowing broad
 * include terms (e.g. TOTP's "token" matches "test-tokenfield" widgets).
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
  birthDateYear: { include: { specific: ['-year', 'birthdate_y', 'birthdayyear', '_year', 'year'] } },
  totp: {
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
  }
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
 * English words to filter out from page titles during autofill matching to
 * prevent generic words from causing false positives.
 */
export const EnglishStopWords = new Set([
  // Authentication related
  'login', 'signin', 'sign', 'register', 'signup', 'account',
  'authentication', 'password', 'access', 'auth', 'session',
  'authenticate', 'credentials', 'logout', 'signout',

  // Navigation/Site sections
  'portal', 'dashboard', 'home', 'welcome', 'page', 'site',
  'secure', 'member', 'user', 'profile', 'settings', 'menu',
  'overview', 'index', 'main', 'start', 'landing',

  // Marketing/Promotional
  'free', 'create', 'new', 'your', 'special', 'offer',
  'deal', 'discount', 'promotion', 'newsletter',

  // Common website sections
  'help', 'support', 'contact', 'about', 'faq', 'terms',
  'privacy', 'cookie', 'service', 'services', 'products',
  'shop', 'store', 'cart', 'checkout',

  // Generic descriptors
  'online', 'web', 'digital', 'mobile', 'my', 'personal',
  'private', 'general', 'default', 'standard', 'website',

  // System/Technical
  'system', 'admin', 'administrator', 'platform', 'portal',
  'gateway', 'api', 'interface', 'console',

  // Time-related
  'today', 'now', 'current', 'latest', 'newest', 'recent',

  // General
  'the', 'and', 'or', 'but', 'to', 'up'
]);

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
  birthDateYear: { include: { specific: ['jaar'] } },
  totp: {
    include: { specific: ['verificatiecode', 'eenmalig', 'authenticatie', 'tweefactor', 'beveiligingscode'] },
    exclude: ['wachtwoord']
  }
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
 * Dutch words to filter out from page titles during autofill matching to
 * prevent generic words from causing false positives.
 */
export const DutchStopWords = new Set([
  // Authentication related
  'inloggen', 'registreren', 'registratie', 'aanmelden',
  'inschrijven', 'uitloggen', 'wachtwoord', 'toegang',
  'authenticatie', 'account',

  // Navigation/Site sections
  'portaal', 'overzicht', 'startpagina', 'welkom', 'pagina',
  'beveiligd', 'lid', 'gebruiker', 'profiel', 'instellingen',
  'menu', 'begin', 'hoofdpagina',

  // Marketing/Promotional
  'gratis', 'nieuw', 'jouw', 'schrijf', 'nieuwsbrief',
  'aanbieding', 'korting', 'speciaal', 'actie',

  // Common website sections
  'hulp', 'ondersteuning', 'contact', 'over', 'voorwaarden',
  'privacy', 'cookie', 'dienst', 'diensten', 'producten',
  'winkel', 'bestellen', 'winkelwagen',

  // Generic descriptors
  'online', 'web', 'digitaal', 'mobiel', 'mijn', 'persoonlijk',
  'privé', 'algemeen', 'standaard',

  // System/Technical
  'systeem', 'beheer', 'beheerder', 'platform', 'portaal',
  'interface', 'console',

  // Time-related
  'vandaag', 'nu', 'huidig', 'recent', 'nieuwste',

  // General
  'je', 'in', 'op', 'de', 'van', 'ons', 'allemaal'
]);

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
  birthDateYear: mergeEntries(EnglishLoginFieldPatterns.birthDateYear, DutchLoginFieldPatterns.birthDateYear),
  totp: mergeEntries(EnglishLoginFieldPatterns.totp, DutchLoginFieldPatterns.totp)
};

/**
 * Combined gender option patterns which includes all supported languages.
 */
export const CombinedGenderOptionPatterns: GenderOptionPatterns = {
  male: [...new Set([...EnglishGenderOptionPatterns.male, ...DutchGenderOptionPatterns.male])],
  female: [...new Set([...EnglishGenderOptionPatterns.female, ...DutchGenderOptionPatterns.female])],
  other: [...new Set([...EnglishGenderOptionPatterns.other, ...DutchGenderOptionPatterns.other])]
};

/**
 * Combined stop words from all supported languages. These are used to filter out generic words from page titles
 * during autofill matching to prevent generic words from causing false positives.
 */
export const CombinedStopWords = new Set([
  ...EnglishStopWords,
  ...DutchStopWords
]);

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
