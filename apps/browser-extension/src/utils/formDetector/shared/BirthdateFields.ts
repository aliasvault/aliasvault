import { CombinedDateLetters } from '@/utils/formDetector/FieldPatterns';

/**
 * The birthdate fields of a form: one date field, or separate day, month and year fields.
 */
export type BirthdateFields = {
  single: HTMLInputElement | null;
  /** The parts dd, mm and yyyy in the single field's order and separator, such as 'dd.mm.yyyy'. */
  format: string;
  day: HTMLInputElement | null;
  month: HTMLInputElement | null;
  year: HTMLInputElement | null;
};

/** The format of a date input, and of a birthdate field without a format hint or page language. */
export const DEFAULT_DATE_FORMAT = 'yyyy-mm-dd';

/** The date parts of an Intl date as they are written in a date format. */
const INTL_DATE_PARTS: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = { day: 'dd', month: 'mm', year: 'yyyy' };

/** How many elements around a date field are searched for its format hint, as long as they hold no other field. */
const MAX_FORMAT_HINT_DEPTH = 4;

const { day: DAY, month: MONTH, year: YEAR } = CombinedDateLetters;

/**
 * Date format hints such as "dd-mm-yyyy", in the date letters of any supported language, with the order of the date parts they
 * stand for; the hint's separator is kept.
 */
const DATE_FORMAT_HINTS: [RegExp, string[]][] = [
  [new RegExp(`[${DAY}]{2}([-/.])[${MONTH}]{2}[-/.][${YEAR}]{2}`), ['dd', 'mm', 'yyyy']],
  [new RegExp(`[${MONTH}]{2}([-/.])[${DAY}]{2}[-/.][${YEAR}]{2}`), ['mm', 'dd', 'yyyy']],
  [new RegExp(`[${YEAR}]{2}([-/.])[${MONTH}]{2}[-/.][${DAY}]{2}`), ['yyyy', 'mm', 'dd']],
];

/** Shorter date format hints, for a placeholder that only shows day and month. */
const DATE_PLACEHOLDER_HINTS: [RegExp, string[]][] = [
  [new RegExp(`[${DAY}]{2}([-/.])[${MONTH}]{2}`), ['dd', 'mm', 'yyyy']],
  [new RegExp(`[${MONTH}]{2}([-/.])[${DAY}]{2}`), ['mm', 'dd', 'yyyy']],
];

/**
 * The date format ("dd.mm.yyyy") of the first hint found in the text, or null without one.
 */
function matchDateFormat(text: string, hints: [RegExp, string[]][]): string | null {
  for (const [regex, parts] of hints) {
    const match = regex.exec(text);
    if (match) {
      return parts.join(match[1]);
    }
  }
  return null;
}

/**
 * The numeric date format of the field's page language ("dd.mm.yyyy" for German), or null without one. A bare "en" is left out:
 * sites all over the world use it, and a month-first date would be read as another valid date on a day-first site.
 */
function pageLanguageDateFormat(field: HTMLInputElement): string | null {
  const language = field.closest('[lang]')?.getAttribute('lang')?.trim();
  if (!language || language.toLowerCase() === 'en') {
    return null;
  }
  try {
    const parts = new Intl.DateTimeFormat(language, { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(2000, 0, 22));
    const order = parts.map(part => INTL_DATE_PARTS[part.type]).filter((part): part is string => !!part);
    const separator = parts.find(part => part.type === 'literal')?.value.trim() ?? '';
    return order.length === 3 && ['-', '/', '.'].includes(separator) ? order.join(separator) : null;
  } catch {
    return null;
  }
}

/**
 * The format of a single date field: a date input's own, else the format hint in the text around it (such as "dd-mm-yyyy" below
 * the field), else in its placeholder, else the date format of the page language.
 */
export function detectDateFormat(field: HTMLInputElement): string {
  if (field.type === 'date') {
    return DEFAULT_DATE_FORMAT;
  }

  let container = field.closest('div');
  for (let depth = 0; container && depth < MAX_FORMAT_HINT_DEPTH; depth++) {
    const elements = [...Array.from(container.getElementsByTagName('label')), ...Array.from(container.getElementsByTagName('span')), container];
    const text = elements.map(element => element.textContent ?? '').join(' ').toLowerCase().replace(/[\s\u00A0]/g, '');
    const format = matchDateFormat(text, DATE_FORMAT_HINTS);
    if (format) {
      return format;
    }

    // A wider element that holds another field holds that field's hint too.
    const parent: HTMLElement | null = container.parentElement;
    container = parent && parent.querySelectorAll('input, select, textarea').length === 1 ? parent.closest('div') : null;
  }

  const placeholder = field.placeholder.toLowerCase().replace(/\s/g, '');
  return matchDateFormat(placeholder, DATE_PLACEHOLDER_HINTS) ?? pageLanguageDateFormat(field) ?? DEFAULT_DATE_FORMAT;
}
