import type { CommonFormWords } from '../FormLanguage';

/**
 * Dutch words shared by every form type.
 */
export const common: CommonFormWords = {
  fieldExclusions: [
    // Search and filter fields
    'zoeken', 'zoek', 'zoekveld', 'zoek-veld', 'zoekinput', 'zoek-input', 'zoekbox', 'zoek-box', 'filter', 'filteren', 'filterveld', 'filter-veld',
    'filterinput', 'filter-input',
    // Settings and configuration fields
    'instelling', 'instellingen', 'configuratie', 'timeout', 'interval',
  ],

  months: ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'],

  dateLetters: {
    day: 'd',
    month: 'm',
    year: 'j',
  },
};
