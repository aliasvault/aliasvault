import type { IdentityFormWords } from '../FormLanguage';

/**
 * German words of name and address forms.
 */
export const identity: IdentityFormWords = {
  personFields: {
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

  fields: {
    middleName: {
      include: {
        specific: ['zweiter vorname', 'zweitname'],
      },
    },
    company: {
      include: {
        specific: ['firmenname', 'firma', 'unternehmen'],
      },
    },
    houseNumberAddition: {
      include: {
        specific: ['hausnummerzusatz', 'zusatz'],
      },
      // The second address line (c/o, floor), not the house number addition.
      exclude: ['adresszusatz'],
    },
    houseNumber: {
      include: {
        specific: ['hausnummer', 'hausnr', 'haus-nr', 'haus_nr'],
      },
    },
    addressLine2: {
      include: {
        specific: ['adresszeile 2', 'adresszeile2', 'adresse2', 'adresse-2', 'adresse_2', 'adresszusatz'],
      },
    },
    addressLine1: {
      include: {
        specific: ['adresszeile 1', 'adresszeile1', 'adresse1', 'adresse-1', 'adresse_1', 'straße', 'strasse', 'adresse', 'anschrift'],
      },
    },
    postalCode: {
      include: {
        specific: ['postleitzahl', 'plz'],
      },
    },
    city: {
      include: {
        specific: ['wohnort', 'stadt', 'ort'],
      },
      // "ort" is part of many other words.
      exclude: ['passwort', 'kennwort', 'antwort', 'sortierung', 'ortsteil', 'sort', 'support', 'report', 'port', 'import', 'export', 'transport'],
    },
    state: {
      include: {
        specific: ['bundesland', 'kanton'],
      },
    },
    country: {
      include: {
        specific: ['land'],
      },
      exclude: ['bundesland', 'deutschland', 'ländercode', 'laendercode'],
    },
    phone: {
      include: {
        specific: ['telefonnummer', 'telefon', 'handy', 'mobil'],
      },
    },
  },

  exclusions: ['gutschein', 'gutscheincode', 'rabattcode'],

  usernameExclusions: ['benutzername', 'nutzername', 'anmeldename'],

  emailExclusions: [],

  checkoutWords: ['kasse', 'versand', 'lieferung', 'zahlung', 'bezahlen'],
};
