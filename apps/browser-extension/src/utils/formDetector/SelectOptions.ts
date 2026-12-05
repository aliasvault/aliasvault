import { CombinedDateOptionPatterns } from '@/utils/formDetector/FieldPatterns';

/**
 * The option of a select that stands for one of `wanted`, matched on its text first (what the user sees) and its value second.
 * A text or value that starts with a wanted number also counts, so "03 - March" stands for "03".
 */
export function findSelectOption(select: HTMLSelectElement, wanted: string[]): HTMLOptionElement | undefined {
  const wantedLower = wanted.map((text) => text.toLowerCase());

  /**
   * Whether an option text or value is one of the wanted ones, read as a whole or by its leading number.
   */
  const matches = (text: string): boolean => {
    const normalized = text.trim().toLowerCase();
    return wantedLower.includes(normalized) || wantedLower.includes(normalized.match(/^\d+/)?.[0] ?? '');
  };

  const options = Array.from(select.options);
  return options.find((option) => matches(option.text)) ?? options.find((option) => matches(option.value));
}

/**
 * The texts a month select may use for `month` (1 to 12): its number with and without a leading zero, and its full and
 * three-letter names in every supported language.
 */
export function monthOptionTexts(month: number): string[] {
  const names = CombinedDateOptionPatterns.months.flatMap((monthNames) => [monthNames[month - 1], monthNames[month - 1].substring(0, 3)]);
  return [month.toString().padStart(2, '0'), month.toString(), ...names];
}
