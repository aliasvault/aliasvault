import { Gender } from '@aliasvault/models/identity';

import { CombinedGenderOptionPatterns } from '@/utils/formDetector/shared/PersonFieldPatterns';

/**
 * A gender or title choice ("Mr." / "Mrs."): a select, a group of radio buttons (native, or custom ones with role="radio"), a
 * custom dropdown with a listbox, with the option that stands for each gender, or a text field that takes the gender as text.
 */
export type GenderChoice = {
  kind: 'select' | 'radio' | 'customRadio' | 'listbox' | 'text';
  /** The select, the first radio button, the button that opens the listbox or the text field. */
  control: HTMLElement;
  options: Partial<Record<Gender, HTMLElement>>;
};

/** Option texts with more words than this are a sentence, not a gender. */
const MAX_OPTION_WORDS = 3;

/** A choice with more options than this is a list such as countries, whose codes "MR" and "MW" read as titles. */
const MAX_CHOICE_OPTIONS = 20;

/**
 * An option text as the gender words are compared: lower case, single spaces and no full stop at the end ("Mr." is "mr").
 */
function normalizeOptionText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, '');
}

/** The words of each gender option, normalized. */
const GENDER_OPTION_WORDS: [Gender, Set<string>][] = [
  [Gender.Male, new Set(CombinedGenderOptionPatterns.male.map(normalizeOptionText))],
  [Gender.Female, new Set(CombinedGenderOptionPatterns.female.map(normalizeOptionText))],
  [Gender.Other, new Set(CombinedGenderOptionPatterns.other.map(normalizeOptionText))],
];

/**
 * The gender an option text stands for: the whole text is a gender word, or one of its few words is ("Male ♂", "I am female").
 */
function optionTextGender(text: string): Gender | null {
  const normalized = normalizeOptionText(text);
  const words = normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const candidates = words.length <= MAX_OPTION_WORDS ? [normalized, ...words] : [normalized];
  return GENDER_OPTION_WORDS.find(([, genderWords]) => candidates.some(candidate => genderWords.has(candidate)))?.[0] ?? null;
}

/**
 * The option that stands for each gender, by the first of its texts that names one, or null when there is no male and female
 * option or too many options: then the options are no gender or title choice.
 */
export function genderOptions(options: [HTMLElement, (string | null | undefined)[]][]): GenderChoice['options'] | null {
  if (options.length > MAX_CHOICE_OPTIONS) {
    return null;
  }
  const byGender: GenderChoice['options'] = {};
  for (const [element, texts] of options) {
    const gender = texts.filter((text): text is string => !!text).map(optionTextGender).find(found => found !== null);
    if (gender && !byGender[gender]) {
      byGender[gender] = element;
    }
  }
  return byGender[Gender.Male] && byGender[Gender.Female] ? byGender : null;
}

/**
 * The texts of the labels of an element, such as the label of a radio button or of a custom radio button.
 */
export function labelTexts(element: HTMLElement): (string | null)[] {
  return 'labels' in element ? Array.from((element as HTMLInputElement).labels ?? []).map(label => label.textContent) : [];
}
