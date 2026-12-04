import { describe, expect, it } from 'vitest';

import { DateFormats, TimeFormats, formatDate, joinIsoDate, splitIsoDate, formatDatePlaceholder, formatDateTime, formatDateTyping, formatDateValue, formatDayMonth, formatTime, guessDateFormat, guessTimeFormat, isValidTimeZone, parseDateTyping, resolveDisplayFormat } from '../DisplayFormat';

import type { DisplayFormat } from '../DisplayFormat';

const AMSTERDAM: DisplayFormat = { dateFormat: DateFormats.DayMonthYearDash, timeFormat: TimeFormats.TwentyFourHour, timeZone: 'Europe/Amsterdam' };

// 31 December 2026, 23:30 UTC: already 1 January 2027 in Amsterdam.
const NEW_YEAR = new Date(Date.UTC(2026, 11, 31, 23, 30));

describe('guessDateFormat', () => {
  it('picks the date format closest to how the locale writes dates', () => {
    expect(guessDateFormat(['nl-NL'])).toBe(DateFormats.DayMonthYearDash);
    expect(guessDateFormat(['en-GB'])).toBe(DateFormats.DayMonthYearSlash);
    expect(guessDateFormat(['de-DE'])).toBe(DateFormats.DayMonthYearDot);
    expect(guessDateFormat(['en-US', 'nl'])).toBe(DateFormats.MonthDayYearSlash);
    expect(guessDateFormat(['sv-SE'])).toBe(DateFormats.YearMonthDayDash);
  });
});

describe('guessTimeFormat', () => {
  it('picks the clock the locale uses', () => {
    expect(guessTimeFormat(['en-US'])).toBe(TimeFormats.TwelveHour);
    expect(guessTimeFormat(['nl-NL'])).toBe(TimeFormats.TwentyFourHour);
  });
});

describe('resolveDisplayFormat', () => {
  it('keeps the stored settings', () => {
    const format = resolveDisplayFormat({ dateFormat: 'YYYY-MM-DD', timeFormat: '12h', timeZone: 'Asia/Tokyo' }, { locales: ['nl-NL'], uses24HourClock: true, timeZone: 'Europe/Amsterdam' });
    expect(format).toEqual({ dateFormat: 'YYYY-MM-DD', timeFormat: '12h', timeZone: 'Asia/Tokyo' });
  });

  it('fills automatic and unknown settings in from the device', () => {
    const format = resolveDisplayFormat({ dateFormat: '', timeFormat: 'unknown', timeZone: 'Not/AZone' }, { locales: ['en-US'], uses24HourClock: true, timeZone: 'Europe/Amsterdam' });
    expect(format).toEqual({ dateFormat: DateFormats.MonthDayYearSlash, timeFormat: TimeFormats.TwentyFourHour, timeZone: 'Europe/Amsterdam' });
  });
});

describe('isValidTimeZone', () => {
  it('accepts IANA zones only', () => {
    expect(isValidTimeZone('Europe/Amsterdam')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
  });
});

describe('formatting moments', () => {
  it('writes the date in the date format and timezone', () => {
    expect(formatDate(NEW_YEAR, AMSTERDAM)).toBe('01-01-2027');
    expect(formatDate(NEW_YEAR, { ...AMSTERDAM, timeZone: 'UTC' })).toBe('31-12-2026');
    expect(formatDate(NEW_YEAR, { ...AMSTERDAM, dateFormat: DateFormats.MonthDayYearSlash })).toBe('01/01/2027');
    expect(formatDate(NEW_YEAR, { ...AMSTERDAM, dateFormat: DateFormats.DayMonthYearDot })).toBe('01.01.2027');
    expect(formatDate(NEW_YEAR, { ...AMSTERDAM, dateFormat: DateFormats.YearMonthDayDash })).toBe('2027-01-01');
  });

  it('writes the day and month without the year', () => {
    expect(formatDayMonth(NEW_YEAR, AMSTERDAM)).toBe('01-01');
    expect(formatDayMonth(NEW_YEAR, { ...AMSTERDAM, timeZone: 'UTC', dateFormat: DateFormats.MonthDayYearSlash })).toBe('12/31');
  });

  it('writes the time on a 24-hour or 12-hour clock', () => {
    expect(formatTime(NEW_YEAR, AMSTERDAM)).toBe('00:30');
    expect(formatTime(NEW_YEAR, { ...AMSTERDAM, timeZone: 'UTC', timeFormat: TimeFormats.TwelveHour })).toBe('11:30 PM');
    expect(formatTime(NEW_YEAR, { ...AMSTERDAM, timeFormat: TimeFormats.TwelveHour })).toBe('12:30 AM');
    expect(formatDateTime(NEW_YEAR, AMSTERDAM)).toBe('01-01-2027 00:30');
  });
});

describe('formatDateValue', () => {
  it('writes a stored calendar date without a timezone shift', () => {
    expect(formatDateValue('1976-07-20', AMSTERDAM)).toBe('20-07-1976');
    expect(formatDateValue('1976-07-20 00:00:00', { dateFormat: DateFormats.MonthDayYearSlash })).toBe('07/20/1976');
    expect(formatDateValue('sometime in July', AMSTERDAM)).toBe('sometime in July');
  });
});

describe('date typing', () => {
  it('places the separators while typing', () => {
    expect(formatDateTyping('2', DateFormats.DayMonthYearDash)).toBe('2');
    expect(formatDateTyping('2007', DateFormats.DayMonthYearDash)).toBe('20-07');
    expect(formatDateTyping('20/07/1976', DateFormats.DayMonthYearDash)).toBe('20-07-1976');
    expect(formatDateTyping('197607', DateFormats.YearMonthDayDash)).toBe('1976-07');
  });

  it('reads a full typed date in the date format', () => {
    expect(parseDateTyping('20-07-1976', DateFormats.DayMonthYearDash)).toBe('1976-07-20');
    expect(parseDateTyping('07/20/1976', DateFormats.MonthDayYearSlash)).toBe('1976-07-20');
    expect(parseDateTyping('1976-07-20', DateFormats.YearMonthDayDash)).toBe('1976-07-20');
    expect(parseDateTyping('31-02-1976', DateFormats.DayMonthYearDash)).toBeNull();
    expect(parseDateTyping('20-07', DateFormats.DayMonthYearDash)).toBeNull();
  });

  it('builds the placeholder from the translated letters', () => {
    expect(formatDatePlaceholder(DateFormats.DayMonthYearDash, 'JJJJ-MM-DD')).toBe('DD-MM-JJJJ');
    expect(formatDatePlaceholder(DateFormats.MonthDayYearSlash, 'YYYY-MM-DD')).toBe('MM/DD/YYYY');
  });
});

describe('splitIsoDate', () => {
  it('splits a stored date, without leading zeros on month and day', () => {
    expect(splitIsoDate('1985-03-04')).toEqual({ year: '1985', month: '3', day: '4' });
    expect(splitIsoDate('1985-03-04 00:00:00')).toEqual({ year: '1985', month: '3', day: '4' });
  });

  it('returns empty parts for no date', () => {
    expect(splitIsoDate('')).toEqual({ year: '', month: '', day: '' });
    expect(splitIsoDate(undefined)).toEqual({ year: '', month: '', day: '' });
    expect(splitIsoDate('0001-01-01')).toEqual({ year: '', month: '', day: '' });
  });
});

describe('joinIsoDate', () => {
  it('joins the parts into YYYY-MM-DD', () => {
    expect(joinIsoDate({ year: '1985', month: '3', day: '4' })).toBe('1985-03-04');
    expect(joinIsoDate({ year: '2000', month: '2', day: '29' })).toBe('2000-02-29');
  });

  it('rejects incomplete parts and dates that do not exist', () => {
    expect(joinIsoDate({ year: '1985', month: '', day: '4' })).toBeNull();
    expect(joinIsoDate({ year: '85', month: '3', day: '4' })).toBeNull();
    expect(joinIsoDate({ year: '1985', month: '2', day: '30' })).toBeNull();
    expect(joinIsoDate({ year: '1985', month: '13', day: '1' })).toBeNull();
  });
});
