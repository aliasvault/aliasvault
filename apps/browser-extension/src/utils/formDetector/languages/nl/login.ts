import type { LoginFormWords } from '../FormLanguage';

/**
 * Dutch words of login and registration forms.
 */
export const login: LoginFormWords = {
  fields: {
    username: {
      include: {
        specific: ['gebruikersnaam', 'gebruiker', 'login', 'identifier'],
      },
    },
    fullName: {
      include: {
        specific: ['volledige naam'],
      },
    },
    firstName: {
      include: {
        specific: ['voornaam', 'naam'],
      },
    },
    lastName: {
      include: {
        specific: ['achternaam'],
      },
    },
    email: {
      include: {
        specific: ['e-mailadres', 'e-mail'],
      },
    },
    emailConfirm: {
      include: {
        specific: ['bevestig', 'herhaal', 'verificatie'],
      },
    },
    password: {
      include: {
        specific: ['wachtwoord', 'pwd'],
      },
    },
    birthdate: {
      include: {
        specific: ['geboortedatum', 'geboorte-datum'],
      },
    },
    gender: {
      include: {
        specific: ['geslacht', 'aanhef'],
      },
    },
    birthDateDay: {
      include: {
        specific: ['dag'],
      },
    },
    birthDateMonth: {
      include: {
        specific: ['maand'],
      },
    },
    birthDateYear: {
      include: {
        specific: ['jaar'],
      },
    },
  },

  genderOptions: {
    male: ['man', 'mannelijk', 'heer'],
    female: ['vrouw', 'vrouwelijk', 'mevrouw'],
    other: ['anders', 'iets', 'overig', 'onbekend'],
  },

  containerHints: ['inloggen', 'aanmelden', 'registreren', 'registratie'],

  usernameInputNames: ['gebruikersnaam', 'gebruiker'],
};
