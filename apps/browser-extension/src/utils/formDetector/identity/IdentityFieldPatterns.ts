import { combineFieldWords, type FieldExclusionPatterns, type FieldPatternEntry, type FieldSignals, mergeEntries, uniqueWords } from '@/utils/formDetector/FieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';
import { TranslationEmailPatterns } from '@/utils/formDetector/login/TranslationPatterns';

/**
 * The fields that describe a person, which address forms (filled with an identity) and registration forms (filled with an alias) share.
 */
export type PersonFieldKey = 'firstName' | 'lastName' | 'fullName' | 'birthdate' | 'gender' | 'birthDateDay' | 'birthDateMonth' | 'birthDateYear';

/**
 * The address and contact fields of a name and address form that have words of their own.
 */
export type IdentityFieldKey = 'middleName' | 'company' | 'houseNumberAddition' | 'houseNumber' | 'addressLine2' | 'addressLine1' | 'postalCode' | 'city'
  | 'state' | 'country' | 'phone';

/**
 * Type for person field patterns. These patterns are used to detect the name, birth date and gender fields in a form.
 */
export type PersonFieldPatterns = Record<PersonFieldKey, FieldPatternEntry>;

/**
 * Type for gender option patterns. These patterns are used to detect individual gender options (radio/select) in the form.
 */
export type GenderOptionPatterns = {
    male: string[];
    female: string[];
    other: string[];
}

/**
 * Type for identity field patterns. These patterns are used to detect individual fields in a name and address form.
 */
export type IdentityFieldPatterns = Record<IdentityFieldKey | 'fullName' | 'firstName' | 'lastName' | 'email', FieldPatternEntry>;

/** The autocomplete tokens of the identity fields that have one. */
const IDENTITY_FIELD_SIGNALS: Partial<Record<IdentityFieldKey, FieldSignals>> = {
  middleName: { autocomplete: ['additional-name'] },
  company: { autocomplete: ['organization'] },
  addressLine2: { autocomplete: ['address-line2'] },
  addressLine1: { autocomplete: ['address-line1', 'street-address'] },
  postalCode: { autocomplete: ['postal-code'] },
  city: { autocomplete: ['address-level2'] },
  state: { autocomplete: ['address-level1'] },
  country: { autocomplete: ['country', 'country-name'] },
  phone: { autocomplete: ['tel', 'tel-national'] },
};

/**
 * Person field patterns of all supported languages, without autocomplete tokens. The login detector uses them for an alias.
 */
export const CombinedPersonFieldPatterns: PersonFieldPatterns = combineFieldWords(FORM_LANGUAGES.map(language => language.identity.personFields));

/**
 * Gender option patterns of all supported languages.
 */
export const CombinedGenderOptionPatterns: GenderOptionPatterns = {
  male: uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.genderOptions.male)),
  female: uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.genderOptions.female)),
  other: uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.genderOptions.other)),
};

/**
 * Identity field patterns of all supported languages. The email field uses the login email words and the app's own translations of "email".
 */
export const CombinedIdentityFieldPatterns: IdentityFieldPatterns = {
  ...combineFieldWords(FORM_LANGUAGES.map(language => language.identity.fields), IDENTITY_FIELD_SIGNALS),
  fullName: { ...CombinedPersonFieldPatterns.fullName, autocomplete: ['name'] },
  firstName: { ...CombinedPersonFieldPatterns.firstName, autocomplete: ['given-name'] },
  lastName: { ...CombinedPersonFieldPatterns.lastName, autocomplete: ['family-name'] },
  email: mergeEntries(...FORM_LANGUAGES.map(language => language.login.fields.email), {
    include: { specific: TranslationEmailPatterns },
    exclude: uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.emailExclusions)),
    autocomplete: ['email'],
    inputType: 'email',
  }),
};

/**
 * Words of all supported languages that mark a field as something an identity never fills, such as a username or a discount code.
 */
export const CombinedIdentityFieldExclusionPatterns: FieldExclusionPatterns = uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.exclusions));
