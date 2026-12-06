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
    fullName: {
      include: {
        specific: ['vollständiger name', 'vollstaendiger name'],
      },
    },
    firstName: {
      include: {
        specific: ['vorname'],
      },
    },
    lastName: {
      include: {
        specific: ['nachname', 'familienname'],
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
    birthdate: {
      include: {
        specific: ['geburtsdatum', 'geburtstag'],
      },
    },
    gender: {
      include: {
        specific: ['geschlecht', 'anrede'],
      },
    },
    birthDateDay: {
      include: {
        specific: ['tag'],
      },
      // A tag input is no day field.
      exclude: ['tags', 'hashtag', 'tagline'],
    },
    birthDateMonth: {
      include: {
        specific: ['monat'],
      },
    },
    birthDateYear: {
      include: {
        specific: ['jahr'],
      },
    },
  },

  genderOptions: {
    male: ['männlich', 'maennlich', 'mann', 'herr'],
    female: ['weiblich', 'frau'],
    other: ['divers', 'andere', 'anderes', 'keine angabe', 'unbekannt'],
  },

  containerHints: ['anmelden', 'anmeldung', 'registrieren', 'registrierung'],

  usernameInputNames: ['benutzername', 'benutzer', 'anmeldename'],
};
