import type { CommonFormWords } from '../FormLanguage';

/**
 * German words shared by every form type.
 */
export const common: CommonFormWords = {
  fieldExclusions: [
    // Search and filter fields
    'suche', 'suchen', 'suchfeld', 'suchbegriff', 'filtern',
    // Settings and configuration fields
    'einstellung', 'einstellungen', 'konfiguration',
  ],

  months: ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'],

  dateLetters: {
    day: 't',
    month: 'm',
    year: 'j',
  },
};
