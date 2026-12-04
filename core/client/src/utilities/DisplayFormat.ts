/**
 * The date formats a user can pick: the order of day, month and year and the separator between them.
 */
export const DateFormats = {
  DayMonthYearDash: 'DD-MM-YYYY',
  DayMonthYearSlash: 'DD/MM/YYYY',
  DayMonthYearDot: 'DD.MM.YYYY',
  MonthDayYearSlash: 'MM/DD/YYYY',
  YearMonthDayDash: 'YYYY-MM-DD',
} as const;

export type DateFormat = typeof DateFormats[keyof typeof DateFormats];

/**
 * The year, month and day of a date; month and day without leading zeros.
 */
export type DateParts = {
  year: string;
  month: string;
  day: string;
};

/**
 * The parts of a stored date (YYYY-MM-DD); all empty when it is not a real date in that form.
 */
export function splitIsoDate(value: string | undefined): DateParts {
  const match = value?.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parts = match ? { year: match[1], month: String(Number(match[2])), day: String(Number(match[3])) } : null;
  return parts && joinIsoDate(parts) ? parts : { year: '', month: '', day: '' };
}

/**
 * The date (YYYY-MM-DD) of a year, month and day, or null when they are incomplete or not a real date.
 */
export function joinIsoDate(parts: DateParts): string | null {
  if (!/^\d{4}$/.test(parts.year) || !/^\d{1,2}$/.test(parts.month) || !/^\d{1,2}$/.test(parts.day)) {
    return null;
  }
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${parts.year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The time formats a user can pick.
 */
export const TimeFormats = {
  TwentyFourHour: '24h',
  TwelveHour: '12h',
} as const;

export type TimeFormat = typeof TimeFormats[keyof typeof TimeFormats];

/**
 * The stored date and time settings of the vault; an empty value means automatic.
 */
export type DisplayFormatSettings = {
  dateFormat: string;
  timeFormat: string;
  timeZone: string;
};

/**
 * What the browser or device tells about its date and time conventions, used for the automatic settings.
 */
export type DeviceDateConventions = {
  locales?: readonly string[];
  uses24HourClock?: boolean;
  timeZone?: string;
};

/**
 * How the apps show dates and times: the user's settings, with the automatic ones filled in from the device.
 */
export type DisplayFormat = {
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  timeZone: string;
};

/**
 * Whether a value is one of the date formats.
 */
export function isDateFormat(value: string): value is DateFormat {
  return (Object.values(DateFormats) as string[]).includes(value);
}

/**
 * Whether a value is one of the time formats.
 */
export function isTimeFormat(value: string): value is TimeFormat {
  return (Object.values(TimeFormats) as string[]).includes(value);
}

/**
 * Whether the runtime knows a timezone (an IANA name such as Europe/Amsterdam).
 */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The timezone of the browser or device.
 */
export function getDeviceTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/**
 * The timezones to pick from besides UTC: well-known cities across the offsets and daylight saving rules.
 */
const TIME_ZONE_CITIES = [
  'Pacific/Honolulu', 'America/Anchorage', 'America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/Mexico_City',
  'America/New_York', 'America/Toronto', 'America/Bogota', 'America/Santiago', 'America/Sao_Paulo', 'America/Argentina/Buenos_Aires',
  'Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'Africa/Lagos', 'Europe/Amsterdam', 'Europe/Berlin', 'Europe/Madrid', 'Europe/Paris',
  'Europe/Rome', 'Europe/Stockholm', 'Europe/Athens', 'Europe/Helsinki', 'Europe/Kyiv', 'Africa/Cairo', 'Africa/Johannesburg', 'Europe/Istanbul',
  'Europe/Moscow', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Tehran', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Shanghai',
  'Asia/Tokyo', 'Asia/Seoul', 'Australia/Sydney', 'Pacific/Auckland',
];

/**
 * A UTC offset in minutes written as UTC+1, UTC+5:30 or UTC-3; just UTC when it is zero.
 */
function formatUtcOffset(minutes: number): string {
  if (minutes === 0) {
    return 'UTC';
  }
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `UTC${minutes < 0 ? '-' : '+'}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

/**
 * The UTC offset in minutes of a timezone at a moment, or null when the runtime does not know the timezone.
 */
function utcOffsetOf(timeZone: string, date: Date): number | null {
  try {
    const { year, month, day, hour, minute } = zonedParts(date, timeZone);
    return (Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)) - Math.floor(date.getTime() / 60000) * 60000) / 60000;
  } catch {
    return null;
  }
}

/**
 * A timezone to pick: the stored value and its label, such as "UTC" or "(UTC+1) Amsterdam".
 */
export type TimeZoneOption = {
  value: string;
  label: string;
};

/**
 * The timezones to pick from: UTC, then the cities by UTC offset at that moment and by name. A stored timezone that is not among them is
 * added, and cities the runtime does not know are left out.
 */
export function getTimeZoneOptions(stored = '', date: Date = new Date()): TimeZoneOption[] {
  const zones = stored && stored !== 'UTC' && !TIME_ZONE_CITIES.includes(stored) ? [...TIME_ZONE_CITIES, stored] : TIME_ZONE_CITIES;
  const UNKNOWN = Number.MAX_SAFE_INTEGER;
  const cities = zones
    .map(value => ({ value, city: value.slice(value.lastIndexOf('/') + 1).replace(/_/g, ' '), offset: utcOffsetOf(value, date) }))
    .filter(zone => zone.offset !== null || zone.value === stored)
    .sort((a, b) => (a.offset ?? UNKNOWN) - (b.offset ?? UNKNOWN) || (a.city < b.city ? -1 : 1))
    .map(({ value, city, offset }) => ({ value, label: offset === null ? value : `(${formatUtcOffset(offset)}) ${city}` }));
  return [{ value: 'UTC', label: 'UTC' }, ...cities];
}

/**
 * The date format closest to how the locales write dates.
 */
export function guessDateFormat(locales?: readonly string[]): DateFormat {
  const parts = new Intl.DateTimeFormat(locales?.length ? [...locales] : undefined, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).formatToParts(new Date(Date.UTC(2000, 10, 22)));
  const order = parts.filter(part => part.type === 'day' || part.type === 'month' || part.type === 'year').map(part => part.type[0]).join('');
  if (order === 'mdy') {
    return DateFormats.MonthDayYearSlash;
  }
  if (order === 'ymd') {
    return DateFormats.YearMonthDayDash;
  }
  const separator = parts.find(part => part.type === 'literal')?.value.trim();
  if (separator === '.') {
    return DateFormats.DayMonthYearDot;
  }
  return separator === '/' ? DateFormats.DayMonthYearSlash : DateFormats.DayMonthYearDash;
}

/**
 * The time format the locales use.
 */
export function guessTimeFormat(locales?: readonly string[]): TimeFormat {
  const options = new Intl.DateTimeFormat(locales?.length ? [...locales] : undefined, { hour: 'numeric' }).resolvedOptions();
  const twelveHour = options.hourCycle ? options.hourCycle === 'h11' || options.hourCycle === 'h12' : options.hour12 === true;
  return twelveHour ? TimeFormats.TwelveHour : TimeFormats.TwentyFourHour;
}

/**
 * The display format of the stored settings, filling each automatic one in from the device.
 */
export function resolveDisplayFormat(settings: DisplayFormatSettings, device: DeviceDateConventions): DisplayFormat {
  let timeFormat: TimeFormat;
  if (isTimeFormat(settings.timeFormat)) {
    timeFormat = settings.timeFormat;
  } else if (device.uses24HourClock !== undefined) {
    timeFormat = device.uses24HourClock ? TimeFormats.TwentyFourHour : TimeFormats.TwelveHour;
  } else {
    timeFormat = guessTimeFormat(device.locales);
  }
  let timeZone = getDeviceTimeZone();
  if (settings.timeZone && isValidTimeZone(settings.timeZone)) {
    timeZone = settings.timeZone;
  } else if (device.timeZone && isValidTimeZone(device.timeZone)) {
    timeZone = device.timeZone;
  }
  return { dateFormat: isDateFormat(settings.dateFormat) ? settings.dateFormat : guessDateFormat(device.locales), timeFormat, timeZone };
}

/**
 * The year, month, day, hour and minute of a moment in a timezone, zero-padded.
 */
function zonedParts(date: Date, timeZone: string): { year: string; month: string; day: string; hour: string; minute: string } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  /**
   * The value of one part.
   */
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find(p => p.type === type)?.value ?? '';
  return { year: part('year').padStart(4, '0'), month: part('month'), day: part('day'), hour: part('hour'), minute: part('minute') };
}

/**
 * The separator of a date format.
 */
function separatorOf(dateFormat: DateFormat): string {
  return dateFormat === DateFormats.YearMonthDayDash ? '-' : dateFormat.charAt(2);
}

/**
 * A year, month and day written in a date format.
 */
function writeDate(year: string, month: string, day: string, dateFormat: DateFormat): string {
  const separator = separatorOf(dateFormat);
  if (dateFormat === DateFormats.MonthDayYearSlash) {
    return [month, day, year].join(separator);
  }
  return dateFormat === DateFormats.YearMonthDayDash ? [year, month, day].join(separator) : [day, month, year].join(separator);
}

/**
 * The date of a moment, in the user's date format and timezone.
 */
export function formatDate(date: Date, format: DisplayFormat): string {
  const { year, month, day } = zonedParts(date, format.timeZone);
  return writeDate(year, month, day, format.dateFormat);
}

/**
 * 31 December of this year written in a date format, the example a date format choice shows; with the day above 12, no two
 * formats look alike.
 */
export function dateFormatExample(dateFormat: DateFormat, now: Date = new Date()): string {
  return writeDate(String(now.getFullYear()).padStart(4, '0'), '12', '31', dateFormat);
}

/**
 * The day and month of a moment without the year, in the order and separator of the user's date format.
 */
export function formatDayMonth(date: Date, format: DisplayFormat): string {
  const { month, day } = zonedParts(date, format.timeZone);
  const separator = separatorOf(format.dateFormat);
  return format.dateFormat === DateFormats.MonthDayYearSlash || format.dateFormat === DateFormats.YearMonthDayDash ? `${month}${separator}${day}` : `${day}${separator}${month}`;
}

/**
 * The time of a moment, in the user's time format and timezone.
 */
export function formatTime(date: Date, format: DisplayFormat): string {
  const { hour, minute } = zonedParts(date, format.timeZone);
  if (format.timeFormat === TimeFormats.TwelveHour) {
    const hours = Number(hour);
    return `${hours % 12 || 12}:${minute} ${hours < 12 ? 'AM' : 'PM'}`;
  }
  return `${hour}:${minute}`;
}

/**
 * The date and time of a moment, in the user's formats and timezone.
 */
export function formatDateTime(date: Date, format: DisplayFormat): string {
  return `${formatDate(date, format)} ${formatTime(date, format)}`;
}

/**
 * A calendar date (such as a birth date) in the user's date format.
 */
export function formatDateValue(value: string, format: Pick<DisplayFormat, 'dateFormat'>): string {
  const match = normalizeDateValue(value, format.dateFormat)?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? writeDate(match[1], match[2], match[3], format.dateFormat) : value;
}

/**
 * The stored date (YYYY-MM-DD) of a date field value, read as typed in the date format; empty when the value is empty, null when it holds
 * no valid date.
 */
export function normalizeDateValue(value: string | undefined, dateFormat: DateFormat): string | null {
  const text = (value ?? '').trim();
  return text === '' ? '' : parseDateTyping(text, dateFormat);
}

/**
 * The placeholder of a date field in a date format, with the letters of the translated YYYY-MM-DD placeholder (such as JJJJ-MM-DD).
 * Uses the English letters when the translation does not start with the year.
 */
export function formatDatePlaceholder(dateFormat: DateFormat, isoPlaceholder: string): string {
  const letters = isoPlaceholder.split(/[-/. ]+/).filter(part => part !== '');
  if (letters.length !== 3 || letters[0].length < Math.max(letters[1].length, letters[2].length)) {
    return dateFormat;
  }
  return writeDate(letters[0], letters[1], letters[2], dateFormat);
}

/**
 * The digit groups of a date format, in the order they are typed.
 */
function digitGroups(dateFormat: DateFormat): number[] {
  return dateFormat === DateFormats.YearMonthDayDash ? [4, 2, 2] : [2, 2, 4];
}

/**
 * The characters that end a group of a typed date.
 */
const TYPED_SEPARATORS = /[-/. ]/;

/**
 * The date of text that starts with a four digit year (such as a pasted 1990-03-05 or 1990/3/5), or null.
 */
function parseYearFirst(text: string): string | null {
  const match = text.trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  return match ? joinIsoDate({ year: match[1], month: match[2], day: match[3] }) : null;
}

/**
 * The text of a date field while typing, in the separator of the date format. A separator the user types ends a group, a digit that does
 * not fit its group starts the next one, and a pasted year-first date is rewritten in the date format.
 */
export function formatDateTyping(text: string, dateFormat: DateFormat): string {
  const pasted = parseYearFirst(text);
  if (pasted && dateFormat !== DateFormats.YearMonthDayDash) {
    return formatDateValue(pasted, { dateFormat });
  }

  // The user's own separators are kept, so an edit in the middle of the text does not shift the other groups.
  const sizes = digitGroups(dateFormat);
  const groups = [''];
  for (const char of text) {
    const last = groups.length - 1;
    if (/\d/.test(char)) {
      if (groups[last].length < sizes[last]) {
        groups[last] += char;
      } else if (groups.length < sizes.length) {
        groups.push(char);
      }
    } else if (TYPED_SEPARATORS.test(char) && groups.length < sizes.length) {
      groups.push('');
    }
  }
  return groups.join(separatorOf(dateFormat));
}

/**
 * The stored date (YYYY-MM-DD) of text typed in a date format, or null when it is not a full, real date.
 */
export function parseDateTyping(text: string, dateFormat: DateFormat): string | null {
  const yearFirst = parseYearFirst(text);
  if (yearFirst) {
    return yearFirst;
  }
  const trimmed = text.trim();
  let groups = trimmed.split(TYPED_SEPARATORS);
  if (groups.length === 1 && /^\d{8}$/.test(trimmed)) {
    groups = dateFormat === DateFormats.YearMonthDayDash ? [trimmed.substring(0, 4), trimmed.substring(4, 6), trimmed.substring(6)] : [trimmed.substring(0, 2), trimmed.substring(2, 4), trimmed.substring(4)];
  }
  if (groups.length !== 3) {
    return null;
  }
  const [first, second, third] = groups;
  if (dateFormat === DateFormats.YearMonthDayDash) {
    return joinIsoDate({ year: first, month: second, day: third });
  }
  return dateFormat === DateFormats.MonthDayYearSlash ? joinIsoDate({ year: third, month: first, day: second }) : joinIsoDate({ year: third, month: second, day: first });
}
