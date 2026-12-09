import type { LoginFormWords } from '../FormLanguage';

/**
 * Dutch words of login and registration forms.
 */
export const login: LoginFormWords = {
  fields: {
    username: {
      include: {
        specific: ['gebruikersnaam', 'gebruiker', 'login', 'identifier', 'accountnaam'],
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
  },

  containerHints: ['inloggen', 'aanmelden', 'registreren', 'registratie'],

  usernameInputNames: ['gebruikersnaam', 'gebruiker'],
};
