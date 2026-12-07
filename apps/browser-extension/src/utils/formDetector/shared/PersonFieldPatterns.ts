import { combineFieldWords, type FieldPatternEntry, uniqueWords } from '@/utils/formDetector/FieldPatterns';
import { FORM_LANGUAGES } from '@/utils/formDetector/languages';

/**
 * The fields that describe a person, which address forms (filled with an identity) and registration forms (filled with an alias) share.
 */
export type PersonFieldKey = 'firstName' | 'lastName' | 'fullName' | 'birthdate' | 'gender' | 'birthDateDay' | 'birthDateMonth' | 'birthDateYear';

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
 * Birthdate field patterns of all supported languages, with their autocomplete tokens.
 */
export const CombinedBirthdateFieldPatterns: Record<'birthdate' | 'birthDateDay' | 'birthDateMonth' | 'birthDateYear', FieldPatternEntry> = {
  birthdate: { ...CombinedPersonFieldPatterns.birthdate, autocomplete: ['bday'] },
  birthDateDay: { ...CombinedPersonFieldPatterns.birthDateDay, autocomplete: ['bday-day'] },
  birthDateMonth: { ...CombinedPersonFieldPatterns.birthDateMonth, autocomplete: ['bday-month'] },
  birthDateYear: { ...CombinedPersonFieldPatterns.birthDateYear, autocomplete: ['bday-year'] },
};
