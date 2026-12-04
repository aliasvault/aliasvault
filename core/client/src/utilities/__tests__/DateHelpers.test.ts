import en from '@aliasvault/i18n/locales/en.json';
import { describe, expect, it } from 'vitest';

import { createDateDisplay, toLocalDateDisplayFormat, toLocalDisplayFormat, toLocalTimeDisplayFormat, toRecentDisplayFormat, toRelativeDisplayFormat } from '../DateHelpers';
import { DateFormats, TimeFormats } from '../DisplayFormat';

import type { DisplayFormat } from '../DisplayFormat';

const reference = new Date('2026-11-16T12:00:00Z');

const FORMAT: DisplayFormat = { dateFormat: DateFormats.DayMonthYearDash, timeFormat: TimeFormats.TwentyFourHour, timeZone: 'Europe/Amsterdam' };

/**
 * Looks a key up in the English translations, picking the English plural form and filling in the count.
 * @param key - The translation key
 * @param options - The count for a plural key
 * @returns The English text
 */
function t(key: string, options?: { count: number }): string {
  const path = options ? `${key}_${options.count === 1 ? 'one' : 'other'}` : key;
  const text = path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], en);
  if (typeof text !== 'string') {
    throw new Error(`Missing translation ${path}`);
  }
  return text.replace('{{count}}', String(options?.count));
}

describe('toRelativeDisplayFormat', () => {
  it('reads under a minute and a future moment as just now', () => {
    expect(toRelativeDisplayFormat('2026-11-16 11:59:30.000', t, reference)).toBe('just now');
    expect(toRelativeDisplayFormat('2026-11-16 12:05:00.000', t, reference)).toBe('just now');
  });

  it('uses the largest whole unit', () => {
    expect(toRelativeDisplayFormat('2026-11-16 11:59:00.000', t, reference)).toBe('1 min ago');
    expect(toRelativeDisplayFormat('2026-11-16 09:00:00.000', t, reference)).toBe('3 hrs ago');
    expect(toRelativeDisplayFormat('2026-11-15 06:00:00.000', t, reference)).toBe('yesterday');
    expect(toRelativeDisplayFormat('2026-11-13 12:00:00.000', t, reference)).toBe('3 days ago');
    expect(toRelativeDisplayFormat('2026-09-01 12:00:00.000', t, reference)).toBe('2 months ago');
    expect(toRelativeDisplayFormat('2023-11-01 12:00:00.000', t, reference)).toBe('3 years ago');
  });

  it('returns a value it cannot parse as-is', () => {
    expect(toRelativeDisplayFormat('not a date', t, reference)).toBe('not a date');
  });
});

describe('toRecentDisplayFormat', () => {
  it('stays relative under two days', () => {
    expect(toRecentDisplayFormat('2026-11-16T11:15:00Z', t, FORMAT, reference)).toBe('45 mins ago');
    expect(toRecentDisplayFormat('2026-11-14T12:00:01Z', t, FORMAT, reference)).toBe('yesterday');
  });

  it('shows the day and month in the user\'s date format from two days on', () => {
    expect(toRecentDisplayFormat('2026-11-14T12:00:00Z', t, FORMAT, reference)).toBe('14-11');
    expect(toRecentDisplayFormat('2026-11-14T12:00:00Z', t, { ...FORMAT, dateFormat: DateFormats.MonthDayYearSlash }, reference)).toBe('11/14');
  });
});

describe('toLocalDisplayFormat', () => {
  it('shows a stored UTC date-time in the user\'s formats and timezone', () => {
    expect(toLocalDisplayFormat('2026-11-16 23:30:00.000', FORMAT)).toBe('17-11-2026 00:30');
    expect(toLocalDisplayFormat('not a date', FORMAT)).toBe('not a date');
  });
});

describe('toLocalDateDisplayFormat', () => {
  it('shows the date of a stored UTC date-time in the user\'s timezone', () => {
    expect(toLocalDateDisplayFormat('2026-11-16 23:30:00.000', FORMAT)).toBe('17-11-2026');
    expect(toLocalDateDisplayFormat('2026-11-16T23:30:00Z', { ...FORMAT, timeZone: 'UTC' })).toBe('16-11-2026');
    expect(toLocalDateDisplayFormat('not a date', FORMAT)).toBe('not a date');
  });
});

describe('toLocalTimeDisplayFormat', () => {
  it('shows the time of a stored UTC date-time in the user\'s timezone', () => {
    expect(toLocalTimeDisplayFormat('2026-11-16 23:30:00.000', FORMAT)).toBe('00:30');
    expect(toLocalTimeDisplayFormat('2026-11-16 23:30:00.000', { ...FORMAT, timeFormat: TimeFormats.TwelveHour })).toBe('12:30 AM');
    expect(toLocalTimeDisplayFormat('not a date', FORMAT)).toBe('not a date');
  });
});

describe('createDateDisplay', () => {
  it('applies the display format and translations to every helper', () => {
    const dates = createDateDisplay(FORMAT, t);
    expect(dates.date('2026-11-16 23:30:00.000')).toBe('17-11-2026');
    expect(dates.time('2026-11-16 23:30:00.000')).toBe('00:30');
    expect(dates.dateTime('2026-11-16 23:30:00.000')).toBe('17-11-2026 00:30');
    expect(dates.recent('2020-11-14T12:00:00Z')).toBe('14-11');
    expect(dates.relative('2020-11-14T12:00:00Z')).toMatch(/years ago$/);
    expect(dates.calendarDate('1990-02-03')).toBe('03-02-1990');
  });
});
