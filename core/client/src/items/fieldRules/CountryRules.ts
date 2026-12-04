import { COUNTRY_CODES, type CountryCode } from '@aliasvault/models/identity';
import { FieldKey } from '@aliasvault/models/vault';

/**
 * Per country code: the English name first (shown when the runtime has no names of its own), then the name in the country's
 * main language and other common names. Imported text is matched against all variations.
 */
const COUNTRY_NAMES: Readonly<Record<CountryCode, readonly string[]>> = {
  AD: ['Andorra'],
  AE: ['United Arab Emirates', 'الإمارات العربية المتحدة', 'UAE'],
  AF: ['Afghanistan', 'افغانستان'],
  AG: ['Antigua & Barbuda'],
  AI: ['Anguilla'],
  AL: ['Albania', 'Shqipëri'],
  AM: ['Armenia', 'Հայաստան'],
  AO: ['Angola'],
  AQ: ['Antarctica'],
  AR: ['Argentina'],
  AS: ['American Samoa'],
  AT: ['Austria', 'Österreich'],
  AU: ['Australia'],
  AW: ['Aruba'],
  AX: ['Åland Islands', 'Åland'],
  AZ: ['Azerbaijan', 'Azərbaycan'],
  BA: ['Bosnia & Herzegovina', 'Bosna i Hercegovina'],
  BB: ['Barbados'],
  BD: ['Bangladesh', 'বাংলাদেশ'],
  BE: ['Belgium', 'België', 'Belgique', 'Belgien'],
  BF: ['Burkina Faso'],
  BG: ['Bulgaria', 'България'],
  BH: ['Bahrain', 'البحرين'],
  BI: ['Burundi', 'Uburundi'],
  BJ: ['Benin', 'Bénin'],
  BL: ['St. Barthélemy', 'Saint-Barthélemy'],
  BM: ['Bermuda'],
  BN: ['Brunei', 'Brunei Darussalam'],
  BO: ['Bolivia', 'Bolivia, Plurinational State of'],
  BQ: ['Caribbean Netherlands', 'Bonaire, Sint Eustatius and Saba', 'Bonaire'],
  BR: ['Brazil', 'Brasil'],
  BS: ['Bahamas'],
  BT: ['Bhutan', 'འབྲུག'],
  BV: ['Bouvet Island', 'Bouvetøya'],
  BW: ['Botswana'],
  BY: ['Belarus', 'Беларусь'],
  BZ: ['Belize'],
  CA: ['Canada'],
  CC: ['Cocos (Keeling) Islands', 'Kepulauan Cocos (Keeling)', 'Cocos Islands'],
  CD: ['Congo - Kinshasa', 'Congo-Kinshasa', 'Democratic Republic of the Congo', 'Congo, Democratic Republic of the', 'DR Congo', 'DRC'],
  CF: ['Central African Republic', 'Ködörösêse tî Bêafrîka'],
  CG: ['Congo - Brazzaville', 'Congo-Brazzaville', 'Republic of the Congo', 'Congo'],
  CH: ['Switzerland', 'Schweiz', 'Suisse', 'Svizzera'],
  CI: ['Côte d’Ivoire', 'Ivory Coast'],
  CK: ['Cook Islands'],
  CL: ['Chile'],
  CM: ['Cameroon', 'Cameroun'],
  CN: ['China', '中国', 'People\'s Republic of China'],
  CO: ['Colombia'],
  CR: ['Costa Rica'],
  CU: ['Cuba'],
  CV: ['Cape Verde', 'Cabo Verde'],
  CW: ['Curaçao'],
  CX: ['Christmas Island'],
  CY: ['Cyprus', 'Κύπρος'],
  CZ: ['Czechia', 'Česko', 'Czech Republic'],
  DE: ['Germany', 'Deutschland'],
  DJ: ['Djibouti'],
  DK: ['Denmark', 'Danmark'],
  DM: ['Dominica'],
  DO: ['Dominican Republic', 'República Dominicana'],
  DZ: ['Algeria', 'الجزائر'],
  EC: ['Ecuador'],
  EE: ['Estonia', 'Eesti'],
  EG: ['Egypt', 'مصر'],
  EH: ['Western Sahara', 'الصحراء الغربية'],
  ER: ['Eritrea', 'ኤርትራ'],
  ES: ['Spain', 'España'],
  ET: ['Ethiopia', 'ኢትዮጵያ'],
  FI: ['Finland', 'Suomi'],
  FJ: ['Fiji'],
  FK: ['Falkland Islands', 'Falkland Islands (Malvinas)'],
  FM: ['Micronesia', 'Micronesia, Federated States of'],
  FO: ['Faroe Islands', 'Føroyar'],
  FR: ['France'],
  GA: ['Gabon'],
  GB: ['United Kingdom', 'UK', 'Great Britain', 'Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland', 'United Kingdom of Great Britain and Northern Ireland'],
  GD: ['Grenada'],
  GE: ['Georgia', 'საქართველო'],
  GF: ['French Guiana', 'Guyane française'],
  GG: ['Guernsey'],
  GH: ['Ghana', 'Gaana'],
  GI: ['Gibraltar'],
  GL: ['Greenland', 'Kalaallit Nunaat'],
  GM: ['Gambia'],
  GN: ['Guinea', 'Guinée'],
  GP: ['Guadeloupe'],
  GQ: ['Equatorial Guinea', 'Guinea Ecuatorial'],
  GR: ['Greece', 'Ελλάδα'],
  GS: ['South Georgia & South Sandwich Islands', 'South Georgia and the South Sandwich Islands'],
  GT: ['Guatemala'],
  GU: ['Guam'],
  GW: ['Guinea-Bissau', 'Guiné-Bissau'],
  GY: ['Guyana'],
  HK: ['Hong Kong SAR China', '中国香港特别行政区', 'Hong Kong'],
  HM: ['Heard & McDonald Islands', 'Heard Island and McDonald Islands'],
  HN: ['Honduras'],
  HR: ['Croatia', 'Hrvatska'],
  HT: ['Haiti'],
  HU: ['Hungary', 'Magyarország'],
  ID: ['Indonesia'],
  IE: ['Ireland', 'Republic of Ireland', 'Eire'],
  IL: ['Israel', 'ישראל'],
  IM: ['Isle of Man'],
  IN: ['India', 'भारत'],
  IO: ['British Indian Ocean Territory'],
  IQ: ['Iraq', 'العراق'],
  IR: ['Iran', 'ایران', 'Iran, Islamic Republic of'],
  IS: ['Iceland', 'Ísland'],
  IT: ['Italy', 'Italia'],
  JE: ['Jersey'],
  JM: ['Jamaica'],
  JO: ['Jordan', 'الأردن'],
  JP: ['Japan', '日本'],
  KE: ['Kenya'],
  KG: ['Kyrgyzstan', 'Кыргызстан'],
  KH: ['Cambodia', 'កម្ពុជា'],
  KI: ['Kiribati'],
  KM: ['Comoros', 'جزر القمر'],
  KN: ['St. Kitts & Nevis'],
  KP: ['North Korea', '북한', 'Democratic People\'s Republic of Korea', 'Korea, Democratic People\'s Republic of'],
  KR: ['South Korea', '대한민국', 'Korea', 'Republic of Korea', 'Korea, Republic of'],
  KW: ['Kuwait', 'الكويت'],
  KY: ['Cayman Islands'],
  KZ: ['Kazakhstan', 'Казахстан'],
  LA: ['Laos', 'ລາວ', 'Lao People\'s Democratic Republic'],
  LB: ['Lebanon', 'لبنان'],
  LC: ['St. Lucia'],
  LI: ['Liechtenstein'],
  LK: ['Sri Lanka', 'ශ්‍රී ලංකාව'],
  LR: ['Liberia'],
  LS: ['Lesotho'],
  LT: ['Lithuania', 'Lietuva'],
  LU: ['Luxembourg', 'Luxemburg'],
  LV: ['Latvia', 'Latvija'],
  LY: ['Libya', 'ليبيا'],
  MA: ['Morocco', 'المغرب'],
  MC: ['Monaco'],
  MD: ['Moldova', 'Republica Moldova', 'Moldova, Republic of'],
  ME: ['Montenegro', 'Црна Гора'],
  MF: ['St. Martin', 'Saint-Martin'],
  MG: ['Madagascar', 'Madagasikara'],
  MH: ['Marshall Islands'],
  MK: ['North Macedonia', 'Северна Македонија', 'Macedonia'],
  ML: ['Mali'],
  MM: ['Myanmar (Burma)', 'မြန်မာ', 'Myanmar', 'Burma'],
  MN: ['Mongolia', 'Монгол'],
  MO: ['Macao SAR China', '中国澳门特别行政区', 'Macao', 'Macau'],
  MP: ['Northern Mariana Islands'],
  MQ: ['Martinique'],
  MR: ['Mauritania', 'موريتانيا'],
  MS: ['Montserrat'],
  MT: ['Malta'],
  MU: ['Mauritius', 'Maurice'],
  MV: ['Maldives'],
  MW: ['Malawi'],
  MX: ['Mexico', 'México'],
  MY: ['Malaysia'],
  MZ: ['Mozambique', 'Moçambique'],
  NA: ['Namibia', 'Namibië'],
  NC: ['New Caledonia', 'Nouvelle-Calédonie'],
  NE: ['Niger', 'Nijar'],
  NF: ['Norfolk Island'],
  NG: ['Nigeria'],
  NI: ['Nicaragua'],
  NL: ['Netherlands', 'Nederland', 'Holland', 'Netherlands (Kingdom of the)'],
  NO: ['Norway', 'Norge'],
  NP: ['Nepal', 'नेपाल'],
  NR: ['Nauru'],
  NU: ['Niue'],
  NZ: ['New Zealand'],
  OM: ['Oman', 'عُمان'],
  PA: ['Panama', 'Panamá'],
  PE: ['Peru', 'Perú'],
  PF: ['French Polynesia', 'Polynésie française'],
  PG: ['Papua New Guinea'],
  PH: ['Philippines', 'Pilipinas'],
  PK: ['Pakistan', 'پاکستان'],
  PL: ['Poland', 'Polska'],
  PM: ['St. Pierre & Miquelon', 'Saint-Pierre-et-Miquelon'],
  PN: ['Pitcairn Islands'],
  PR: ['Puerto Rico'],
  PS: ['Palestinian Territories', 'الأراضي الفلسطينية', 'Palestine', 'State of Palestine', 'Palestine, State of'],
  PT: ['Portugal'],
  PW: ['Palau'],
  PY: ['Paraguay'],
  QA: ['Qatar', 'قطر'],
  RE: ['Réunion', 'La Réunion'],
  RO: ['Romania', 'România'],
  RS: ['Serbia', 'Србија'],
  RU: ['Russia', 'Россия', 'Russian Federation'],
  RW: ['Rwanda', 'U Rwanda'],
  SA: ['Saudi Arabia', 'المملكة العربية السعودية'],
  SB: ['Solomon Islands'],
  SC: ['Seychelles'],
  SD: ['Sudan', 'السودان'],
  SE: ['Sweden', 'Sverige'],
  SG: ['Singapore'],
  SH: ['St. Helena', 'Saint Helena, Ascension and Tristan da Cunha'],
  SI: ['Slovenia', 'Slovenija'],
  SJ: ['Svalbard & Jan Mayen', 'Svalbard og Jan Mayen'],
  SK: ['Slovakia', 'Slovensko'],
  SL: ['Sierra Leone'],
  SM: ['San Marino'],
  SN: ['Senegal', 'Senegaal'],
  SO: ['Somalia', 'Soomaaliya'],
  SR: ['Suriname'],
  SS: ['South Sudan', 'جنوب السودان'],
  ST: ['São Tomé & Príncipe', 'São Tomé e Príncipe'],
  SV: ['El Salvador'],
  SX: ['Sint Maarten'],
  SY: ['Syria', 'سوريا', 'Syrian Arab Republic'],
  SZ: ['Eswatini', 'Swaziland'],
  TC: ['Turks & Caicos Islands'],
  TD: ['Chad', 'تشاد'],
  TF: ['French Southern Territories', 'Terres australes françaises'],
  TG: ['Togo'],
  TH: ['Thailand', 'ไทย'],
  TJ: ['Tajikistan', 'Тоҷикистон'],
  TK: ['Tokelau'],
  TL: ['Timor-Leste', 'East Timor'],
  TM: ['Turkmenistan', 'Türkmenistan'],
  TN: ['Tunisia', 'تونس'],
  TO: ['Tonga'],
  TR: ['Türkiye', 'Turkey'],
  TT: ['Trinidad & Tobago'],
  TV: ['Tuvalu'],
  TW: ['Taiwan', '台湾', 'Taiwan, Province of China'],
  TZ: ['Tanzania', 'Tanzania, United Republic of'],
  UA: ['Ukraine', 'Україна'],
  UG: ['Uganda'],
  UM: ['U.S. Outlying Islands', 'United States Minor Outlying Islands'],
  US: ['United States', 'USA', 'United States of America', 'America'],
  UY: ['Uruguay'],
  UZ: ['Uzbekistan', 'Oʻzbekiston'],
  VA: ['Vatican City', 'Città del Vaticano', 'Holy See', 'Vatican'],
  VC: ['St. Vincent & Grenadines', 'Saint Vincent and the Grenadines'],
  VE: ['Venezuela', 'Venezuela, Bolivarian Republic of'],
  VG: ['British Virgin Islands', 'Virgin Islands (British)'],
  VI: ['U.S. Virgin Islands', 'Virgin Islands (U.S.)'],
  VN: ['Vietnam', 'Việt Nam', 'Viet Nam'],
  VU: ['Vanuatu'],
  WF: ['Wallis & Futuna', 'Wallis-et-Futuna'],
  WS: ['Samoa'],
  XK: ['Kosovo', 'Kosovë'],
  YE: ['Yemen', 'اليمن'],
  YT: ['Mayotte'],
  ZA: ['South Africa'],
  ZM: ['Zambia'],
  ZW: ['Zimbabwe'],
};

/** Country names a host registered per language, for a runtime without Intl.DisplayNames (Hermes in the mobile app). */
const registeredNames = new Map<string, ReadonlyMap<string, string>>();

/** The Intl.DisplayNames per language, or null where the runtime has none. */
const displayNames = new Map<string, Intl.DisplayNames | null>();

/** Normalized names to country codes, built on first use. */
let codesByName: Map<string, CountryCode> | null = null;

/**
 * A name reduced for matching: lower case, without accents, dots and apostrophes, "&" as "and", "St." as "Saint" and no leading "the".
 */
function matchKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[.'’]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim().replace(/^st /, 'saint ').replace(/^the /, '');
}

/**
 * The country code of a stored or imported country: a code in any case or a name from the table, else null.
 */
export function countryCode(text: string | null | undefined): CountryCode | null {
  const trimmed = text?.trim() ?? '';
  const upper = trimmed.toUpperCase();
  if ((COUNTRY_CODES as readonly string[]).includes(upper)) {
    return upper as CountryCode;
  }
  if (!codesByName) {
    codesByName = new Map();
    for (const code of COUNTRY_CODES) {
      for (const name of COUNTRY_NAMES[code]) {
        codesByName.set(matchKey(name), code);
      }
    }
  }
  return trimmed ? codesByName.get(matchKey(trimmed)) ?? null : null;
}

/**
 * The name of a country code in a language: the names a host registered, else the runtime's, else English; null for no known code.
 */
export function countryName(code: string, language: string): string | null {
  if (!(COUNTRY_CODES as readonly string[]).includes(code)) {
    return null;
  }
  const registered = registeredNames.get(language)?.get(code);
  if (registered) {
    return registered;
  }
  if (!displayNames.has(language)) {
    let names: Intl.DisplayNames | null = null;
    try {
      names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([language, 'en'], { type: 'region', fallback: 'none' }) : null;
    } catch {
      names = null;
    }
    displayNames.set(language, names);
  }
  return displayNames.get(language)?.of(code) ?? COUNTRY_NAMES[code as CountryCode][0];
}

/**
 * Register the country names of a language, by code, for a runtime without Intl.DisplayNames; blank names are left out.
 */
export function registerCountryNames(language: string, names: Readonly<Record<string, string>>): void {
  registeredNames.set(language, new Map(Object.entries(names).filter(([, name]) => name.trim() !== '')));
}

/**
 * Whether a field holds a country code, shown by its country name.
 */
export function isCountryField(fieldKey: string): boolean {
  return fieldKey === FieldKey.IdentityCountry;
}

/**
 * A value of a country field as it is stored: a known country as its code, anything else (and other fields) as-is.
 */
export function normalizeCountryValue(fieldKey: string, value: string): string {
  return isCountryField(fieldKey) ? countryCode(value) ?? value : value;
}
