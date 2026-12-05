/*
 * Pattern types and vocabulary shared by every form type. Vocabulary of one form type lives in its own folder (login/, card/).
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
 * Type for date option patterns. These patterns are used to detect individual date options (select) in the form.
 * Each array in months must contain exactly 12 elements representing the months in a specific language.
 */
export type DateOptionPatterns = {
    months: string[][];
}

/**
 * Type for field exclusion patterns. These patterns are used to exclude fields from autofill detection.
 * Fields matching these patterns should not trigger the autofill popup, even if they match
 * other field patterns (like username or email).
 */
export type FieldExclusionPatterns = string[];

/**
 * English date option patterns. These are used to detect the month name in the date field.
 */
export const EnglishDateOptionPatterns: DateOptionPatterns = {
  months: [
    ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
  ],
};

/**
 * English field exclusion patterns. These patterns identify fields that should NOT trigger autofill,
 * such as search boxes, filters, and configuration fields. These are commonly found in admin panels,
 * data tables, settings pages, and navigation areas where autofill would be inappropriate.
 */
export const EnglishFieldExclusionPatterns: FieldExclusionPatterns = [
  // Search and filter fields
  'search', 'find', 'lookup', 'searchbox', 'search-box', 'searchfield', 'search-field', 'searchinput', 'search-input', 'searchquery', 'search-query',
  'filter', 'filterable', 'filterinput', 'filter-input', 'filterfield', 'filter-field', 'filterbox', 'filter-box',
  // Settings and configuration fields
  'setting', 'settings', 'config', 'configuration', 'timeout', 'duration', 'interval', 'refresh', 'access'
];

/**
 * Dutch field exclusion patterns. These patterns identify fields that should NOT trigger autofill.
 */
export const DutchFieldExclusionPatterns: FieldExclusionPatterns = [
  // Search and filter fields
  'zoeken', 'zoek', 'zoekveld', 'zoek-veld', 'zoekinput', 'zoek-input', 'zoekbox', 'zoek-box',
  'filter', 'filteren', 'filterveld', 'filter-veld', 'filterinput', 'filter-input',
  // Settings and configuration fields
  'instelling', 'instellingen', 'configuratie', 'timeout', 'interval',
];

/**
 * Dutch date option patterns. These are used to detect the month name in the date field.
 */
export const DutchDateOptionPatterns: DateOptionPatterns = {
  months: [
    ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']
  ],
};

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
 * Combined date option patterns which includes all supported languages.
 * Each array in months must contain exactly 12 elements representing the months in a specific language.
 * These are used to detect the month name in the date field.
 */
export const CombinedDateOptionPatterns: DateOptionPatterns = {
  months: [
    ...EnglishDateOptionPatterns.months,
    ...DutchDateOptionPatterns.months
  ],
};

/**
 * Combined field exclusion patterns from all supported languages. These patterns identify fields
 * that should NOT trigger autofill, regardless of whether they match other field patterns.
 * This prevents false positives on search boxes and filters commonly found
 * in admin panels, data tables, and navigation areas.
 */
export const CombinedFieldExclusionPatterns: FieldExclusionPatterns = [
  ...new Set([...EnglishFieldExclusionPatterns, ...DutchFieldExclusionPatterns])
];
