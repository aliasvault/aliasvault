import { COUNTRY_CODES } from '@aliasvault/models/identity';
import { FieldKey, FieldTypes } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { DateFormats } from '../../../utilities/DisplayFormat';
import { countryCode, countryName, normalizeCountryValue, registerCountryNames } from '../CountryRules';
import { getFieldChoices, getFieldOptionLabel } from '../FieldOptions';
import { normalizeFieldValue } from '../FieldValidation';

/**
 * Returns the key, as the tests need no translations.
 */
const t = (key: string): string => key;

describe('countryCode', () => {
  it('reads a code in any case, the English name, the local name and common other names', () => {
    expect(countryCode(' nl ')).toBe('NL');
    expect(countryCode('The Netherlands')).toBe('NL');
    expect(countryCode('Deutschland')).toBe('DE');
    expect(countryCode('United States of America')).toBe('US');
    expect(countryCode('Great Britain')).toBe('GB');
    expect(countryCode('Turkey')).toBe('TR');
    expect(countryCode('Côte d’Ivoire')).toBe('CI');
    expect(countryCode('Saint Vincent and the Grenadines')).toBe('VC');
    expect(countryCode('Россия')).toBe('RU');
  });

  it('returns null for blank text, an unknown name or a code outside the list', () => {
    expect(countryCode('')).toBeNull();
    expect(countryCode(null)).toBeNull();
    expect(countryCode('Atlantis')).toBeNull();
    expect(countryCode('EU')).toBeNull();
  });

  it('knows a name for every code', () => {
    expect(COUNTRY_CODES.filter(code => countryCode(countryName(code, 'en') ?? '') !== code)).toEqual([]);
  });
});

describe('countryName', () => {
  it('names a code in the language, and nothing for an unknown code', () => {
    expect(countryName('NL', 'en')).toBe('Netherlands');
    expect(countryName('DE', 'nl')).toBe('Duitsland');
    expect(countryName('Atlantis', 'en')).toBeNull();
  });

  it('prefers the names a host registered for the language', () => {
    registerCountryNames('x-test', { NL: 'Registered Netherlands', DE: ' ' });
    expect(countryName('NL', 'x-test')).toBe('Registered Netherlands');
    expect(countryName('DE', 'x-test')).toBe('Germany');
  });
});

describe('country field', () => {
  it('stores a known country as its code and keeps other text, and leaves other fields alone', () => {
    expect(normalizeCountryValue(FieldKey.IdentityCountry, 'Netherlands')).toBe('NL');
    expect(normalizeCountryValue(FieldKey.IdentityCountry, 'Atlantis')).toBe('Atlantis');
    expect(normalizeCountryValue(FieldKey.IdentityCity, 'Netherlands')).toBe('Netherlands');
    expect(normalizeFieldValue(FieldKey.IdentityCountry, FieldTypes.Text, 'usa', DateFormats.YearMonthDayDash)).toBe('US');
  });

  it('offers every country sorted by its name in the language and selects a stored name', () => {
    const { choices, selected } = getFieldChoices(FieldKey.IdentityCountry, 'Holland', t, 'nl');
    expect(choices).toHaveLength(COUNTRY_CODES.length);
    expect(selected).toBe('NL');
    const names = choices.map(choice => choice.label);
    expect(names).toEqual([...names].sort(new Intl.Collator('nl').compare));
    expect(choices.find(choice => choice.value === 'DE')?.label).toBe('Duitsland');
  });

  it('keeps a stored value that is no country as an extra last choice', () => {
    const { choices, selected } = getFieldChoices(FieldKey.IdentityCountry, ' Atlantis ', t, 'en');
    expect(choices.at(-1)).toEqual({ value: 'Atlantis', label: 'Atlantis' });
    expect(selected).toBe('Atlantis');
  });

  it('labels a stored value with its country name, or a gender with its translation key', () => {
    expect(getFieldOptionLabel(FieldKey.IdentityCountry, 'us', t, 'en')).toBe('United States');
    expect(getFieldOptionLabel(FieldKey.IdentityCountry, 'Atlantis', t, 'en')).toBeNull();
    expect(getFieldOptionLabel(FieldKey.IdentityGender, 'female', t, 'en')).toBe('settings.identityGeneratorSettings.genderOptions.female');
    expect(getFieldOptionLabel(FieldKey.IdentityCity, 'Amsterdam', t, 'en')).toBeNull();
  });
});
