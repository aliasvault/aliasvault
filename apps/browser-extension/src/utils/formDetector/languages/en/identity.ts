import type { IdentityFormWords } from '../FormLanguage';

/**
 * English words of name and address forms.
 */
export const identity: IdentityFormWords = {
  personFields: {
    fullName: {
      include: {
        specific: ['fullname', 'full-name', 'full name'],
      },
    },
    firstName: {
      include: {
        specific: ['firstname', 'first-name', 'first_name', 'fname', 'given-name'],
        generic: ['name'],
      },
    },
    lastName: {
      include: {
        specific: ['lastname', 'last-name', 'last_name', 'lname', 'surname', 'family-name', 'last name', 'family name'],
      },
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

  fields: {
    middleName: {
      include: {
        specific: ['middlename', 'middle-name', 'middle_name', 'middle name', 'additional-name'],
      },
    },
    company: {
      include: {
        specific: ['company', 'organization', 'organisation', 'business name'],
      },
    },
    houseNumberAddition: {
      include: {
        specific: [
          'housenumberaddition', 'house-number-addition', 'house_number_addition', 'house number addition', 'housenumbersuffix',
          'house number suffix',
        ],
      },
    },
    houseNumber: {
      include: {
        specific: [
          'housenumber', 'house-number', 'house_number', 'house number', 'houseno', 'house-no', 'house_no', 'streetnumber', 'street-number',
          'street_number', 'street number',
        ],
      },
    },
    addressLine2: {
      include: {
        specific: [
          'address2', 'address-2', 'address_2', 'addressline2', 'address-line2', 'address-line-2', 'address_line2', 'address_line_2',
          'address line 2', 'apartment', 'suite',
        ],
      },
    },
    addressLine1: {
      include: {
        specific: [
          'address1', 'address-1', 'address_1', 'addressline1', 'address-line1', 'address-line-1', 'address_line1', 'address_line_1',
          'address line 1', 'street', 'address',
        ],
      },
    },
    postalCode: {
      include: {
        specific: [
          'postalcode', 'postal-code', 'postal_code', 'postal code', 'postcode', 'post-code', 'post_code', 'post code', 'zipcode', 'zip-code',
          'zip_code', 'zip code', 'postal', 'zip',
        ],
      },
    },
    city: {
      include: {
        specific: ['city', 'town', 'locality', 'suburb'],
      },
      exclude: ['capacity', 'ethnicity', 'publicity', 'electricity'],
    },
    state: {
      include: {
        specific: ['state', 'province', 'region', 'county'],
      },
      exclude: ['statement', 'estate'],
    },
    country: {
      include: {
        specific: ['country'],
      },
    },
    phone: {
      include: {
        specific: ['phone', 'mobile', 'telephone'],
      },
    },
  },

  exclusions: ['coupon', 'discount', 'voucher', 'promo', 'giftcard', 'gift-card'],

  usernameExclusions: ['username', 'user-name', 'user_name', 'accountname', 'account-name', 'account_name', 'account name'],

  emailExclusions: ['mailing'],

  checkoutWords: ['checkout', 'shipping', 'delivery', 'payment', 'billing'],
};
