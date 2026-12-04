import { Gender } from '@aliasvault/models/identity';
import { ItemTypes, type ItemType } from '@aliasvault/models/vault';

import { countryCode } from '../../../items/fieldRules/CountryRules';
import { joinIsoDate } from '../../../utilities/DisplayFormat';
import { parseDateExact } from '../../shared/DateTimeUtils';
import { isBlank, nonBlank } from '../../shared/StringUtils';

import type { ImportedIdentity } from '../models/ImportedIdentity';

/** A day/month order {@link parseDateExact} reads. */
export type DayMonthFormat = Parameters<typeof parseDateExact>[1];

/** The gender option of each lower case spelling; M, F and X are the codes on passports and ID cards. */
const GENDER_SPELLINGS: Readonly<Record<string, Gender>> = {
  m: Gender.Male,
  male: Gender.Male,
  man: Gender.Male,
  f: Gender.Female,
  female: Gender.Female,
  woman: Gender.Female,
  x: Gender.Other,
  other: Gender.Other,
  diverse: Gender.Other,
  'non-binary': Gender.Other,
  nonbinary: Gender.Other,
};

/**
 * Split a URL column that may hold several comma separated URLs.
 * @param url - The URL text
 * @returns The URLs, or null when there are none
 */
export function parseUrls(url: string | null | undefined): string[] | null {
  const urls = (url ?? '').split(',').map(u => u.trim()).filter(u => u.length > 0);
  return urls.length > 0 ? urls : null;
}

/**
 * Map a source's item type name to an item type.
 * @param value - The source's type name
 * @param types - Lower case type names to item types
 * @returns The item type, Login for unknown names, or null when the name is empty
 */
export function mapItemType(value: string | null | undefined, types: Readonly<Record<string, ItemType>>): ItemType | null {
  if (isBlank(value)) {
    return null;
  }
  const key = value.toLowerCase();
  return Object.hasOwn(types, key) ? types[key] : ItemTypes.Login;
}

/**
 * Split a full name on its first space into a first name and the rest as last name.
 * @param fullName - The full name
 * @returns The first and last name, null when absent
 */
export function splitFullName(fullName: string | null | undefined): Pick<ImportedIdentity, 'FirstName' | 'LastName'> {
  const [first, ...rest] = (fullName ?? '').split(/\s+/).filter(part => part.length > 0);
  return { FirstName: first ?? null, LastName: rest.length > 0 ? rest.join(' ') : null };
}

/**
 * Split a street address that may span several lines into its first line and the other lines joined with commas.
 * @param street - The street address
 * @returns Address line 1 and 2, null when absent
 */
export function splitAddressLines(street: string | null | undefined): Pick<ImportedIdentity, 'AddressLine1' | 'AddressLine2'> {
  const [first, ...rest] = nonBlank((street ?? '').split(/\r?\n/).map(line => line.trim()));
  return { AddressLine1: first ?? null, AddressLine2: rest.length > 0 ? rest.join(', ') : null };
}

/**
 * Parse a calendar date such as a birth date: YYYY-MM-DD, where a time after it is dropped rather than converted, or one of the given day/month orders.
 * @param value - The text
 * @param formats - The day/month orders to try after YYYY-MM-DD
 * @returns The date at UTC midnight, or null when the text holds no real date
 */
export function parseCalendarDate(value: string | null | undefined, formats: readonly DayMonthFormat[] = []): Date | null {
  const text = value?.trim() ?? '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(text);
  if (iso) {
    const date = joinIsoDate({ year: iso[1], month: iso[2], day: iso[3] });
    return date === null ? null : new Date(`${date}T00:00:00Z`);
  }
  return formats.map(format => parseDateExact(text, format)).find(date => date !== null) ?? null;
}

/**
 * Map a gender to the gender options (Male, Female, Other) by its common English spellings and document codes.
 * @param value - The source's gender
 * @returns The gender option, the trimmed text when it matches none, or null when blank
 */
export function normalizeGender(value: string | null | undefined): string | null {
  const text = value?.trim() ?? '';
  if (text === '') {
    return null;
  }
  const key = text.toLowerCase();
  return Object.hasOwn(GENDER_SPELLINGS, key) ? GENDER_SPELLINGS[key] : text;
}

/**
 * The country code of a country, as an identity stores it: a code in any case or a known name (such as "Netherlands" or "USA").
 * @param value - The country
 * @returns The code, the trimmed text when it names no known country, or null when blank
 */
export function normalizeCountry(value: string | null | undefined): string | null {
  const text = value?.trim() ?? '';
  return text === '' ? null : countryCode(text) ?? text;
}
