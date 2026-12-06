import type { CommonFormWords } from '../FormLanguage';

/**
 * English words shared by every form type.
 */
export const common: CommonFormWords = {
  fieldExclusions: [
    // Search and filter fields
    'search', 'find', 'lookup', 'searchbox', 'search-box', 'searchfield', 'search-field', 'searchinput', 'search-input', 'searchquery',
    'search-query', 'filter', 'filterable', 'filterinput', 'filter-input', 'filterfield', 'filter-field', 'filterbox', 'filter-box',
    // Settings and configuration fields
    'setting', 'settings', 'config', 'configuration', 'timeout', 'duration', 'interval', 'refresh', 'access',
  ],

  months: ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'],

  dateLetters: {
    day: 'd',
    month: 'm',
    year: 'y',
  },
};
