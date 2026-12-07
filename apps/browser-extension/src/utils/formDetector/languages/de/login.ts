import type { LoginFormWords } from '../FormLanguage';

/**
 * German words of login and registration forms.
 */
export const login: LoginFormWords = {
  fields: {
    username: {
      include: {
        specific: ['benutzername', 'benutzer', 'nutzername', 'anmeldename'],
      },
    },
    email: {
      include: {
        specific: ['e-mail-adresse', 'emailadresse', 'e-mail'],
      },
    },
    emailConfirm: {
      include: {
        specific: ['bestätigen', 'bestaetigen', 'bestätigung', 'bestaetigung', 'wiederholen', 'wiederholung'],
      },
    },
    password: {
      include: {
        specific: ['passwort', 'kennwort'],
      },
      exclude: ['einmalpasswort', 'einmalkennwort'],
    },
  },

  containerHints: ['anmelden', 'anmeldung', 'registrieren', 'registrierung'],

  usernameInputNames: ['benutzername', 'benutzer', 'anmeldename'],
};
