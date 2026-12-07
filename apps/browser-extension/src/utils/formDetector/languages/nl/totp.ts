import type { TotpFormWords } from '../FormLanguage';

/**
 * Dutch words of 2FA code forms.
 */
export const totp: TotpFormWords = {
  field: {
    include: {
      specific: ['verificatiecode', 'eenmalig', 'authenticatie', 'tweefactor', 'beveiligingscode'],
    },
    exclude: ['wachtwoord', 'postcode'],
  },

  emailVerification: {
    resendCode: [/opnieuw\s+verzenden/i, /verstuur\s+opnieuw/i, /code\s+opnieuw/i, /opnieuw\s+versturen/i],
    changeEmail: [/ander\s+e-?mail/i, /wijzig\s+e-?mail/i, /e-?mail\s+wijzigen/i, /ander\s+e-?mailadres/i],
  },
};
