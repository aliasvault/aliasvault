import type { CardFormWords } from '../FormLanguage';

/**
 * Dutch words of payment card forms.
 */
export const card: CardFormWords = {
  fields: {
    cardholder: {
      include: {
        specific: ['kaarthouder', 'naam op kaart', 'naam op de kaart'],
      },
    },
    number: {
      include: {
        specific: ['kaartnummer', 'creditcardnummer'],
      },
    },
    expiry: {
      include: {
        specific: ['vervaldatum', 'verloopdatum', 'geldig tot', 'mm/jj', 'mm / jj'],
      },
    },
    expiryMonth: {
      include: {
        specific: ['vervalmaand', 'verval-maand', 'verval_maand', 'verval maand'],
      },
    },
    expiryYear: {
      include: {
        specific: ['vervaljaar', 'verval-jaar', 'verval_jaar', 'verval jaar'],
      },
    },
    cvv: {
      include: {
        specific: ['beveiligingscode'],
      },
    },
  },

  exclusions: ['cadeau', 'cadeaukaart', 'cadeaubon', 'kortingscode', 'klantenkaart'],
};
