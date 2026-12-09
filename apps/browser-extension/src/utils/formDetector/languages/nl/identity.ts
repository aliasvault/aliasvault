import type { IdentityFormWords } from '../FormLanguage';

/**
 * Dutch words of name and address forms.
 */
export const identity: IdentityFormWords = {
  personFields: {
    fullName: {
      include: {
        specific: ['volledige naam'],
      },
    },
    firstName: {
      include: {
        specific: ['voornaam'],
        generic: ['naam'],
      },
    },
    lastName: {
      include: {
        specific: ['achternaam'],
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
    male: ['man', 'mannelijk', 'meneer', 'heer', 'de heer', 'dhr', 'dhr.'],
    female: ['vrouw', 'vrouwelijk', 'mevrouw', 'mevr', 'mevr.', 'mw', 'mw.'],
    other: ['anders', 'iets', 'overig', 'onbekend'],
  },

  fields: {
    middleName: {
      include: {
        specific: ['tussenvoegsel'],
      },
    },
    company: {
      include: {
        specific: ['bedrijfsnaam', 'bedrijf', 'organisatie'],
      },
    },
    houseNumberAddition: {
      include: {
        specific: ['toevoeging', 'huisnummertoevoeging'],
      },
    },
    houseNumber: {
      include: {
        specific: ['huisnummer', 'huisnr', 'huis-nr', 'huis_nr'],
      },
    },
    addressLine1: {
      include: {
        specific: ['adresregel 1', 'adresregel1', 'adres1', 'adres-1', 'adres_1', 'straatnaam', 'straat', 'adres'],
      },
    },
    addressLine2: {
      include: {
        specific: ['adresregel 2', 'adresregel2', 'adres2', 'adres-2', 'adres_2'],
      },
    },
    postalCode: {
      include: {
        specific: ['postcode'],
      },
    },
    city: {
      include: {
        specific: ['woonplaats', 'plaatsnaam', 'plaats', 'stad'],
      },
    },
    state: {
      include: {
        specific: ['provincie'],
      },
    },
    country: {
      include: {
        specific: ['land'],
      },
      exclude: ['nederland', 'landcode', 'landnummer'],
    },
    phone: {
      include: {
        specific: ['telefoonnummer', 'telefoon', 'mobiel'],
      },
    },
  },

  exclusions: ['kortingscode', 'cadeaubon', 'cadeaukaart'],

  usernameExclusions: ['gebruikersnaam', 'accountnaam'],

  emailExclusions: [],

  checkoutWords: ['afrekenen', 'kassa', 'bezorging', 'verzending', 'betaling', 'betalen'],
};
