/**
 * Centralized utility for formatting Date values consistently across the client application.
 * All dates are stored in UTC with the format: "yyyy-MM-dd HH:mm:ss.fff" (23 characters).
 * This format ensures:
 * - SQLite native support for date functions
 * - No timezone ambiguity (all dates are UTC)
 * - Consistent precision with milliseconds for accurate sorting/comparison
 * - Readable space separator instead of 'T'
 * - Lexicographic sorting works correctly
 */

import { formatDate, formatDateTime, formatDateValue, formatDayMonth, formatTime } from './DisplayFormat';

import type { DisplayFormat } from './DisplayFormat';

/**
 * Formats a Date to the standard format string: "yyyy-MM-dd HH:mm:ss.fff" (23 characters).
 * @param date - The Date to format
 * @returns Formatted date-time string in format "yyyy-MM-dd HH:mm:ss.fff"
 */
export function toStandardFormat(date: Date): string {
  return date.toISOString()
    .replace('T', ' ')
    .replace('Z', '')
    .substring(0, 23);
}

/**
 * Formats the current UTC time to the standard format string.
 * @returns Formatted current UTC date-time string
 */
export function now(): string {
  return toStandardFormat(new Date());
}

/**
 * Parses a stored date-time string as UTC; a value without a timezone designator is read as UTC, not local time.
 * @param value - The date-time string, in the standard format or ISO 8601
 * @returns The date, or the epoch when the value cannot be read
 */
export function fromStandardFormat(value: string | null | undefined): Date {
  const date = parseUtc(value ?? '');
  return isNaN(date.getTime()) ? new Date(0) : date;
}

/**
 * Formats a date-time returned by the API (UTC by default) in the user's date and time format and timezone.
 * @param value - The date-time string as returned by the API
 * @param format - The user's display format
 * @returns The formatted date-time, or the raw value when it cannot be parsed
 */
export function toLocalDisplayFormat(value: string, format: DisplayFormat): string {
  return formatUtc(value, format, formatDateTime);
}

/**
 * Formats a stored UTC date-time as a date in the user's date format and timezone.
 * @param value - The date-time string, in the standard format or ISO 8601
 * @param format - The user's display format
 * @returns The formatted date, or the raw value when it cannot be parsed
 */
export function toLocalDateDisplayFormat(value: string, format: DisplayFormat): string {
  return formatUtc(value, format, formatDate);
}

/**
 * Formats a stored UTC date-time as a time in the user's time format and timezone.
 * @param value - The date-time string, in the standard format or ISO 8601
 * @param format - The user's display format
 * @returns The formatted time, or the raw value when it cannot be parsed
 */
export function toLocalTimeDisplayFormat(value: string, format: DisplayFormat): string {
  return formatUtc(value, format, formatTime);
}

/**
 * Parses a date-time string as UTC and formats it with the given formatter.
 * @param value - The date-time string
 * @param format - The user's display format
 * @param formatter - The display formatter
 * @returns The formatted value, or the raw value when it cannot be parsed
 */
function formatUtc(value: string, format: DisplayFormat, formatter: (date: Date, format: DisplayFormat) => string): string {
  const date = parseUtc(value);
  return isNaN(date.getTime()) ? value : formatter(date, format);
}

/** Translates a key, with a count for the plural keys. */
type Translate = (key: string, options?: { count: number }) => string;

/** Plural translation keys for the relative formats, largest unit first, with the unit length in seconds. */
const RELATIVE_UNITS: [string, number][] = [['common.timeAgo.years', 31536000], ['common.timeAgo.months', 2592000], ['common.timeAgo.days', 86400], ['common.timeAgo.hours', 3600], ['common.timeAgo.minutes', 60]];

/** Age in seconds up to which a date-time reads as "yesterday", and {@link toRecentDisplayFormat} stays relative. */
const RECENT_SECONDS = 172800;

/**
 * Formats a stored date-time as a relative time, such as "just now", "yesterday" or "3 years ago".
 * @param value - The date-time string, in the standard format or ISO 8601
 * @param t - The translation function
 * @param reference - The moment to compare with, now by default
 * @returns The relative time, or the raw value when it cannot be parsed
 */
export function toRelativeDisplayFormat(value: string, t: Translate, reference: Date = new Date()): string {
  const date = parseUtc(value);
  return isNaN(date.getTime()) ? value : formatRelative(secondsAgo(date, reference), t);
}

/**
 * Formats a stored date-time as a relative time while it is under two days old, and as a day and month in the user's date format after that.
 * @param value - The date-time string, in the standard format or ISO 8601
 * @param t - The translation function
 * @param format - The user's display format
 * @param reference - The moment to compare with, now by default
 * @returns The relative time or date, or the raw value when it cannot be parsed
 */
export function toRecentDisplayFormat(value: string, t: Translate, format: DisplayFormat, reference: Date = new Date()): string {
  const date = parseUtc(value);
  if (isNaN(date.getTime())) {
    return value;
  }
  const seconds = secondsAgo(date, reference);
  return seconds < RECENT_SECONDS ? formatRelative(seconds, t) : formatDayMonth(date, format);
}

/**
 * The display helpers with the user's display format and translations applied; stored date-times are read as UTC.
 */
export type DateDisplay = {
  /** A stored date-time as a date. */
  date: (value: string) => string;
  /** A stored date-time as a time. */
  time: (value: string) => string;
  /** A stored date-time as a date and time. */
  dateTime: (value: string) => string;
  /** A stored date-time as a relative time under two days old, as a day and month after that. */
  recent: (value: string) => string;
  /** A stored date-time as a relative time. */
  relative: (value: string) => string;
  /** A calendar date (YYYY-MM-DD, such as a birth date) without a timezone shift. */
  calendarDate: (value: string) => string;
};

/**
 * Creates the display helpers for a display format and translation function.
 * @param format - The user's display format
 * @param t - The translation function
 * @returns The display helpers
 */
export function createDateDisplay(format: DisplayFormat, t: Translate): DateDisplay {
  return {
    /** A stored date-time as a date. */
    date: value => toLocalDateDisplayFormat(value, format),
    /** A stored date-time as a time. */
    time: value => toLocalTimeDisplayFormat(value, format),
    /** A stored date-time as a date and time. */
    dateTime: value => toLocalDisplayFormat(value, format),
    /** A stored date-time as a relative time or a day and month. */
    recent: value => toRecentDisplayFormat(value, t, format),
    /** A stored date-time as a relative time. */
    relative: value => toRelativeDisplayFormat(value, t),
    /** A calendar date without a timezone shift. */
    calendarDate: value => formatDateValue(value, format),
  };
}

/**
 * The seconds between a date and the reference moment; a date after the reference (clock skew) counts as zero.
 * @param date - The date
 * @param reference - The moment to compare with
 * @returns The age in seconds, never negative
 */
function secondsAgo(date: Date, reference: Date): number {
  return Math.max(0, (reference.getTime() - date.getTime()) / 1000);
}

/**
 * Formats an age in seconds in the largest whole unit; under a minute reads as "just now".
 * @param seconds - The age in seconds
 * @param t - The translation function
 * @returns The relative time
 */
function formatRelative(seconds: number, t: Translate): string {
  if (seconds >= 86400 && seconds < RECENT_SECONDS) {
    return t('common.timeAgo.yesterday');
  }
  const match = RELATIVE_UNITS.find(([, length]) => seconds >= length);
  return match ? t(match[0], { count: Math.floor(seconds / match[1]) }) : t('common.timeAgo.justNow');
}

/**
 * Parses a date-time string, reading one without a timezone designator as UTC.
 * @param value - The date-time string
 * @returns The date, invalid when the value cannot be read
 */
function parseUtc(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}[T ][\d:.]+$/.test(value) ? `${value.replace(' ', 'T')}Z` : value);
}
