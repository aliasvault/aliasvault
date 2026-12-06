import type { TotpFormWords } from '../FormLanguage';

/**
 * German words of 2FA code forms.
 */
export const totp: TotpFormWords = {
  field: {
    include: {
      specific: [
        'bestätigungscode', 'bestaetigungscode', 'verifizierungscode', 'sicherheitscode', 'einmalcode', 'einmalpasswort', 'einmal-passwort',
        'authentifizierungscode', 'authentifizierung', 'zwei-faktor', 'zweifaktor', '2-faktor',
      ],
    },
    exclude: ['passwort', 'kennwort'],
  },

  emailVerification: {
    resendCode: [/erneut\s+senden/i, /erneut\s+schicken/i, /code\s+erneut/i, /nochmal\s+senden/i, /neuen\s+code/i],
    changeEmail: [/andere\s+e-?mail/i, /e-?mail(-?adresse)?\s+ändern/i, /e-?mail(-?adresse)?\s+aendern/i],
  },
};
