import type { CardFormWords } from '../FormLanguage';

/**
 * German words of payment card forms.
 */
export const card: CardFormWords = {
  fields: {
    cardholder: {
      include: {
        specific: ['karteninhaber', 'name auf der karte'],
      },
    },
    number: {
      include: {
        specific: ['kartennummer', 'kreditkarte'],
      },
    },
    expiry: {
      include: {
        specific: [
          'ablaufdatum', 'gültig bis', 'gueltig bis', 'gültigkeitsdatum', 'gueltigkeitsdatum', 'verfallsdatum', 'verfalldatum', 'mm/jj', 'mm / jj',
        ],
      },
    },
    expiryMonth: {
      include: {
        specific: ['ablaufmonat', 'ablauf-monat', 'ablauf_monat', 'gültigkeitsmonat', 'gueltigkeitsmonat', 'verfallsmonat'],
      },
    },
    expiryYear: {
      include: {
        specific: ['ablaufjahr', 'ablauf-jahr', 'ablauf_jahr', 'gültigkeitsjahr', 'gueltigkeitsjahr', 'verfallsjahr'],
      },
    },
    cvv: {
      include: {
        specific: ['prüfnummer', 'pruefnummer', 'prüfziffer', 'pruefziffer', 'sicherheitscode'],
      },
    },
  },

  exclusions: ['gutschein', 'gutscheincode', 'geschenkkarte', 'geschenkgutschein', 'rabattcode', 'aktionscode', 'kundenkarte'],
};
