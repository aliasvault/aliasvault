import { describe, expect, it } from 'vitest';

import { normalizeCountry, normalizeGender, parseCalendarDate } from '../FieldParsers';

/**
 * The YYYY-MM-DD of a parsed date, or null.
 * @param value - The text
 * @param formats - The day/month orders to try
 * @returns The date
 */
const parsed = (value: string | null, formats: Parameters<typeof parseCalendarDate>[1] = []): string | null => parseCalendarDate(value, formats)?.toISOString().substring(0, 10) ?? null;

describe('parseCalendarDate', () => {
  it('reads YYYY-MM-DD and drops a time after it instead of converting it', () => {
    expect(parsed('1990-02-03')).toBe('1990-02-03');
    expect(parsed(' 1990-02-03 00:00:00 ')).toBe('1990-02-03');
    expect(parsed('1990-02-03T23:30:00-05:00')).toBe('1990-02-03');
    expect(parsed('1990-02-03T00:00:00.000Z')).toBe('1990-02-03');
  });

  it('rejects what is no real date, including the 0001-01-01 of older vaults', () => {
    for (const value of [null, '', '1990-02-30', '1990-13-01', '0001-01-01', '90-02-03', '1990-2-3', '1990-02-03abc', 'March 3, 1990', '03/02/1990']) {
      expect(parsed(value)).toBeNull();
    }
  });

  it('tries the given day/month orders after YYYY-MM-DD', () => {
    expect(parsed('03/02/1990', ['MM/dd/yyyy', 'dd/MM/yyyy'])).toBe('1990-03-02');
    expect(parsed('31/12/1990', ['MM/dd/yyyy', 'dd/MM/yyyy'])).toBe('1990-12-31');
    expect(parsed('31-12-90', ['dd-MM-yyyy'])).toBeNull();
  });
});

describe('normalizeGender', () => {
  it('maps the common spellings and document codes to the gender options', () => {
    expect(['M', 'male', ' Man '].map(normalizeGender)).toEqual(['Male', 'Male', 'Male']);
    expect(['F', 'FEMALE', 'woman'].map(normalizeGender)).toEqual(['Female', 'Female', 'Female']);
    expect(['X', 'other', 'Non-binary', 'diverse'].map(normalizeGender)).toEqual(['Other', 'Other', 'Other', 'Other']);
  });

  it('keeps other text as-is and is null when blank', () => {
    expect(normalizeGender(' Vrouw ')).toBe('Vrouw');
    expect(normalizeGender('  ')).toBeNull();
    expect(normalizeGender(undefined)).toBeNull();
  });
});

describe('normalizeCountry', () => {
  it('turns a code or a known name into the country code', () => {
    expect(normalizeCountry('nl')).toBe('NL');
    expect(normalizeCountry(' Netherlands ')).toBe('NL');
    expect(normalizeCountry('Nederland')).toBe('NL');
    expect(normalizeCountry('usa')).toBe('US');
    expect(normalizeCountry('UK')).toBe('GB');
    expect(normalizeCountry('St Kitts and Nevis')).toBe('KN');
    expect(normalizeCountry("Cote d'Ivoire")).toBe('CI');
  });

  it('keeps text that names no known country as-is, and blank as null', () => {
    expect(normalizeCountry(' Atlantis ')).toBe('Atlantis');
    expect(normalizeCountry('EU')).toBe('EU');
    expect(normalizeCountry('')).toBeNull();
  });
});
