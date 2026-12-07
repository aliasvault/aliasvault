import { combineFieldWords, type FieldExclusionPatterns, type FieldPatternEntry, type FieldSignals, mergeEntries, uniqueWords } from '@/utils/formDetector/FieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';
import { TranslationEmailPatterns } from '@/utils/formDetector/login/TranslationPatterns';
import { CombinedPersonFieldPatterns } from '@/utils/formDetector/shared/PersonFieldPatterns';

/**
 * The address and contact fields of a name and address form that have words of their own.
 */
export type IdentityFieldKey = 'middleName' | 'company' | 'houseNumberAddition' | 'houseNumber' | 'addressLine2' | 'addressLine1' | 'postalCode' | 'city'
  | 'state' | 'country' | 'phone';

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

/** The identity field patterns before {@link excludingFields} is applied. */
const IDENTITY_FIELD_PATTERNS: IdentityFieldPatterns = {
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
 * The entry with the specific words of the other fields as exclude words: the word that comes last in a field's text decides.
 */
function excludingFields(entry: FieldPatternEntry, fields: (keyof IdentityFieldPatterns)[]): FieldPatternEntry {
  return { ...entry, exclude: uniqueWords([...entry.exclude ?? [], ...fields.flatMap(field => IDENTITY_FIELD_PATTERNS[field].include.specific)]) };
}

/**
 * Identity field patterns of all supported languages. The email field uses the login email words and the app's own translations of "email".
 * A field named after its address group ("shipping-address[firstname]") is no street, and "autocomplete-postcode" (which holds
 * "e-post", Swedish for email) no email field.
 */
export const CombinedIdentityFieldPatterns: IdentityFieldPatterns = {
  ...IDENTITY_FIELD_PATTERNS,
  addressLine1: excludingFields(IDENTITY_FIELD_PATTERNS.addressLine1, ['firstName', 'lastName', 'middleName', 'company', 'phone', 'city', 'country', 'state']),
  email: excludingFields(IDENTITY_FIELD_PATTERNS.email, ['postalCode']),
};

/**
 * Words of all supported languages that mark a field as something an identity never fills, such as a discount code.
 */
export const CombinedIdentityFieldExclusionPatterns: FieldExclusionPatterns = uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.exclusions));

/**
 * Words of all supported languages of a username field, which an identity never fills unless it is an email input.
 */
export const CombinedIdentityUsernameExclusionPatterns: FieldExclusionPatterns = uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.usernameExclusions));

/**
 * Words of all supported languages of a checkout step, such as "payment" on its next button.
 */
export const CombinedCheckoutWords: string[] = uniqueWords(FORM_LANGUAGES.flatMap(language => language.identity.checkoutWords));
