import type { CardFieldKey } from '@/utils/formDetector/card/CardFieldPatterns';
import type { FieldWords } from '@/utils/formDetector/FieldPatterns';
import type { IdentityFieldKey } from '@/utils/formDetector/identity/IdentityFieldPatterns';
import type { LoginFieldKey } from '@/utils/formDetector/login/LoginFieldPatterns';
import type { GenderOptionPatterns, PersonFieldKey } from '@/utils/formDetector/shared/PersonFieldPatterns';
import type { EmailVerificationPatterns } from '@/utils/formDetector/totp/TotpFieldPatterns';

/*
 * The words one language uses in the forms the extension fills, one section per file of a language folder. 
 * All words are lowercase; field words match as substrings of a field's id, name, label and other
 * texts, exclusion words match as whole words.
 */

/**
 * The twelve month names of a language, January first, as month selects show them.
 */
export type MonthNames = [string, string, string, string, string, string, string, string, string, string, string, string];

/**
 * Words every form type uses.
 */
export type CommonFormWords = {
  /** Words that mark a field as one that is never filled, such as a search box or a settings field. */
  fieldExclusions: string[];
  /** Month names, used to pick the option of a month select. */
  months: MonthNames;
  /** The letter this language writes for each date part in a date format hint, as the "d", "m" and "y" of "dd-mm-yyyy". */
  dateLetters: { day: string; month: string; year: string };
};

/**
 * Words of login and registration forms.
 */
export type LoginFormWords = {
  /** The words of each login field. */
  fields: Record<LoginFieldKey, FieldWords>;
  /** Words in the id or class of the element that holds a login form inside a dialog. */
  containerHints: string[];
  /** Exact names or ids of an input that holds the username, also when it is hidden. */
  usernameInputNames: string[];
};

/**
 * Words of name and address forms.
 */
export type IdentityFormWords = {
  /** The words of each name, birth date and gender field, which registration forms filled with an alias share. */
  personFields: Record<PersonFieldKey, FieldWords>;
  /** Option texts and values of each gender. */
  genderOptions: GenderOptionPatterns;
  /** The words of each address and contact field. */
  fields: Record<IdentityFieldKey, FieldWords>;
  /** Words that mark a field as something an identity never fills, such as a discount code. */
  exclusions: string[];
  /** Words of a username field, which an identity never fills unless it is an email input (some checkouts name their email field "username"). */
  usernameExclusions: string[];
  /** Words that mark a field with "mail" in its name as no email field, such as a mailing address. */
  emailExclusions: string[];
  /** Words of a checkout step on its buttons, headings or page path, such as "payment" or "shipping". */
  checkoutWords: string[];
};

/**
 * Words of payment card forms.
 */
export type CardFormWords = {
  /** The words of each payment card field. */
  fields: Record<CardFieldKey, FieldWords>;
  /** Words that mark a field as some other kind of card or code, so it is never filled with a payment card. */
  exclusions: string[];
};

/**
 * Words of 2FA code forms.
 */
export type TotpFormWords = {
  /** The words of the one-time code field. */
  field: FieldWords;
  /** Link and button texts that mark a code form as an email verification instead of 2FA. */
  emailVerification: EmailVerificationPatterns;
};

/**
 * All form words of one language, assembled by the index.ts of its language folder.
 */
export type FormLanguage = {
  common: CommonFormWords;
  login: LoginFormWords;
  identity: IdentityFormWords;
  card: CardFormWords;
  totp: TotpFormWords;
};
