import type { LoginFormWords } from '../FormLanguage';

/**
 * English words of login and registration forms.
 */
export const login: LoginFormWords = {
  fields: {
    username: {
      include: {
        specific: ['username', 'login', 'identifier', 'user'],
      },
    },
    fullName: {
      include: {
        specific: ['fullname', 'full-name', 'full name'],
      },
    },
    firstName: {
      include: {
        specific: ['firstname', 'first-name', 'first_name', 'fname', 'name', 'given-name'],
      },
    },
    lastName: {
      include: {
        specific: ['lastname', 'last-name', 'last_name', 'lname', 'surname', 'family-name'],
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
    birthdate: {
      include: {
        specific: ['birthdate', 'birth-date', 'dob', 'date-of-birth'],
      },
    },
    gender: {
      include: {
        specific: ['gender', 'sex'],
      },
    },
    birthDateDay: {
      include: {
        specific: ['-day', 'birthdate_d', 'birthdayday', '_day', 'day'],
      },
    },
    birthDateMonth: {
      include: {
        specific: ['-month', 'birthdate_m', 'birthdaymonth', '_month', 'month'],
      },
    },
    birthDateYear: {
      include: {
        specific: ['-year', 'birthdate_y', 'birthdayyear', '_year', 'year'],
      },
    },
  },

  genderOptions: {
    male: ['male', 'man', 'm', 'gender1', 'mr', 'mr.'],
    female: ['female', 'woman', 'f', 'gender2', 'mrs', 'mrs.', 'ms', 'ms.'],
    other: ['other', 'diverse', 'non-binary', 'nonbinary', 'non binary', 'custom', 'prefer not', 'unknown', 'gender3'],
  },

  containerHints: ['login', 'register', 'auth'],

  usernameInputNames: ['user', 'username', 'email', 'e-mail', 'login', 'identifier', 'account'],
};
