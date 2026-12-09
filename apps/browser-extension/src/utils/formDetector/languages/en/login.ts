import type { LoginFormWords } from '../FormLanguage';

/**
 * English words of login and registration forms.
 */
export const login: LoginFormWords = {
  fields: {
    username: {
      include: {
        specific: ['username', 'login', 'identifier', 'user', 'accountname', 'account-name', 'account_name', 'account name'],
      },
    },
    email: {
      include: {
        specific: ['email', 'mail', 'emailaddress'],
      },
    },
    emailConfirm: {
      include: {
        specific: ['confirm', 'verification', 'repeat', 'retype', 'verify', 'email2'],
      },
    },
    password: {
      include: {
        specific: ['password', 'pwd', 'pass'],
      },
      // A field named after a one-time code is the 2FA field, not the password.
      exclude: [
        'otp', 'totp', 'tfa', '2fa', 'mfa', 'twofa', 'authenticator', 'one-time', 'onetime', 'verification-code', 'verificationcode', 'two-factor',
        'second-factor', 'auth-code', 'security-code', 'six-digit',
      ],
    },
  },

  containerHints: ['login', 'register', 'auth'],

  usernameInputNames: ['user', 'username', 'email', 'e-mail', 'login', 'identifier', 'account'],
};
