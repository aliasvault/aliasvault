import { FORM_LANGUAGES } from '@/utils/formDetector/languages';

/*
 * Pattern types shared by every form type, and the words of all languages that every form type uses. The words themselves live
 * in languages/, one folder per language.
 */

/**
 * The set of terms that mark a field as a given type, split into two categories:
 * - `specific`: strong terms that identify the field type on their own (e.g. "totp", "2fa").
 * - `generic`: terms too weak to stand alone (e.g. bare "code", "token"); optional.
 */
export type IncludePatterns = {
    specific: string[];
    generic?: string[];
}

/**
 * A single field pattern entry: terms that match a field type (see {@link IncludePatterns}),
 * plus optional terms that veto a match. Exclusions are applied with whole-word semantics
 * and let us narrow broad include patterns (e.g. "token" hits "test-tokenfield" widgets
 * that aren't actually 2FA inputs).
 */
export type FieldPatternEntry = {
    /** Terms that mark a field as a given type, split into two categories: specific and generic. */
    include: IncludePatterns;
    /** Terms that hard-negate a match. */
    exclude?: string[];
    /** Autocomplete tokens that identify the field on their own (e.g. `cc-number`). */
    autocomplete?: string[];
    /** Input type that identifies the field on its own (e.g. `email`). */
    inputType?: string;
    /** Terms in an aria-describedby id that identify the field on their own (e.g. `usernameMessage`). */
    describedByIds?: string[];
}

/**
 * All include terms for an entry (specific + generic). Used by field-level matching.
 */
export function includeTerms(entry: FieldPatternEntry): string[] {
  return [...entry.include.specific, ...(entry.include.generic ?? [])];
}

/**
 * Only the strong (specific) include terms for an entry, omitting generic ones.
 * Used by looser context searches that need high precision.
 */
export function specificIncludeTerms(entry: FieldPatternEntry): string[] {
  return entry.include.specific;
}

/**
 * The words of one language for one field type: the terms that mark the field, and the terms that veto a match.
 */
export type FieldWords = Pick<FieldPatternEntry, 'include' | 'exclude'>;

/**
 * The language-neutral signals of a field type: autocomplete tokens, input type and aria-describedby ids.
 */
export type FieldSignals = Omit<FieldPatternEntry, 'include' | 'exclude'>;

/**
 * Type for date option patterns. Each array in months holds the 12 month names of one language.
 */
export type DateOptionPatterns = {
    months: string[][];
}

/**
 * Type for field exclusion patterns: words that mark a field as one that must never be filled, such as a search box.
 */
export type FieldExclusionPatterns = string[];

/**
 * The given words without duplicates, in their first order.
 */
export function uniqueWords(words: string[]): string[] {
  return [...new Set(words)];
}

/**
 * Merge per-field-type entries from one or more languages, deduping each list while preserving original order.
 * The specific / generic split of `include` is preserved across the merge; the first `inputType` wins.
 */
export function mergeEntries(...entries: FieldPatternEntry[]): FieldPatternEntry {
  const specific = [...new Set(entries.flatMap(e => e.include.specific))];
  const generic = [...new Set(entries.flatMap(e => e.include.generic ?? []))];
  const include: IncludePatterns = generic.length > 0 ? { specific, generic } : { specific };
  const merged: FieldPatternEntry = { include };

  const exclude = [...new Set(entries.flatMap(e => e.exclude ?? []))];
  const autocomplete = [...new Set(entries.flatMap(e => e.autocomplete ?? []))];
  const describedByIds = [...new Set(entries.flatMap(e => e.describedByIds ?? []))];
  const inputType = entries.find(e => e.inputType)?.inputType;
  if (exclude.length > 0) {
    merged.exclude = exclude;
  }
  if (autocomplete.length > 0) {
    merged.autocomplete = autocomplete;
  }
  if (describedByIds.length > 0) {
    merged.describedByIds = describedByIds;
  }
  if (inputType) {
    merged.inputType = inputType;
  }
  return merged;
}

/**
 * One entry per field type: the words of every language merged in language order, plus the field type's language-neutral signals.
 */
export function combineFieldWords<K extends string>(languages: Record<K, FieldWords>[], signals: Partial<Record<K, FieldSignals>> = {}): Record<K, FieldPatternEntry> {
  const keys = Object.keys(languages[0]) as K[];
  return Object.fromEntries(keys.map(key => [key, { ...mergeEntries(...languages.map(words => words[key])), ...signals[key] }])) as Record<K, FieldPatternEntry>;
}

/**
 * The month names of every supported language, used to pick the option of a month select.
 */
export const CombinedDateOptionPatterns: DateOptionPatterns = {
  months: FORM_LANGUAGES.map(language => language.common.months),
};

/**
 * The letters any supported language writes for each date part in a date format hint, such as the "d", "m" and "y" of
 * "dd-mm-yyyy" (other languages use their own letters), for use in a regex character class.
 */
export const CombinedDateLetters = {
  day: uniqueWords(FORM_LANGUAGES.map(language => language.common.dateLetters.day)).join(''),
  month: uniqueWords(FORM_LANGUAGES.map(language => language.common.dateLetters.month)).join(''),
  year: uniqueWords(FORM_LANGUAGES.map(language => language.common.dateLetters.year)).join(''),
};

/**
 * Words of every supported language that mark a field as one that is never filled, such as a search box or a settings field.
 */
export const CombinedFieldExclusionPatterns: FieldExclusionPatterns = uniqueWords(FORM_LANGUAGES.flatMap(language => language.common.fieldExclusions));
