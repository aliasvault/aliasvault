import { FieldTypes, type FieldType } from '@aliasvault/models/vault';

import { isBlank, nonBlank, nullIfBlank } from '../../../shared/StringUtils';
import { addCustomField, addCustomFieldSection } from '../../readers/ArchiveImport';
import { parseCalendarDate, splitFullName } from '../../readers/FieldParsers';
import { getProperty, isJsonObject, readBoolean, readNumber, readObject, readObjectArray, readString, readStringArray, requireObject, type JsonObject } from '../../readers/JsonReader';

import type { ImportedCredential } from '../../models/ImportedCredential';
import type { ImportedCreditcard } from '../../models/ImportedCreditcard';

/*
 * The Proton Pass JSON export (data.json inside a .zip export).
 */

/** Proton Pass item states; older exports leave the state out, which means active. */
export const ProtonPassItemStates = { Active: 1, Trashed: 2 } as const;

/** Proton Pass autofill URL modes. */
export const ProtonPassAutofillModes = { Default: 0, Exact: 1, Never: 2, StartWith: 3, Pattern: 4, RegularExpression: 5, ExactPath: 6 } as const;

/** The default vault; its items go to the root folder instead of a "Personal" folder. */
const DEFAULT_VAULT_NAME = 'personal';

/** The lists of custom fields an identity keeps per details section. */
const IDENTITY_DETAIL_FIELD_LISTS = ['extraPersonalDetails', 'extraAddressDetails', 'extraContactDetails', 'extraWorkDetails'];

/** The "yyyy-MM-dd" date of a timestamp field. */
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Autofill modes whose URL is a website. */
const URL_AUTOFILL_MODES: ReadonlySet<number> = new Set([ProtonPassAutofillModes.Default, ProtonPassAutofillModes.Exact, ProtonPassAutofillModes.StartWith, ProtonPassAutofillModes.ExactPath]);

/**
 * The export root.
 */
export type ProtonPassJsonExport = {
  UserId: string | null;
  Version: string | null;
  Encrypted: boolean;
  /** The vaults, keyed by vault id. */
  Vaults: Map<string, ProtonPassVault>;
};

/**
 * A vault.
 */
export type ProtonPassVault = {
  Name: string | null;
  Description: string | null;
  Display: ProtonPassDisplay | null;
  Folders: ProtonPassFolder[];
  /** The items as raw JSON. */
  Items: unknown[];
};

/**
 * Vault display settings.
 */
export type ProtonPassDisplay = {
  Color: number;
  Icon: number;
};

/**
 * A folder inside a vault.
 */
export type ProtonPassFolder = {
  FolderId: string | null;
  ParentFolderId: string | null;
  Name: string | null;
};

/**
 * An item envelope.
 */
export type ProtonPassItem = {
  ItemId: string | null;
  ShareId: string | null;
  FolderId: string | null;
  Data: ProtonPassItemData | null;
  /** One of {@link ProtonPassItemStates}. */
  State: number | null;
  /** The generated email of an alias item. */
  AliasEmail: string | null;
  ContentFormatVersion: number | null;
  CreateTime: number | null;
  ModifyTime: number | null;
  Pinned: boolean;
  ShareCount: number;
  Files: (string | null)[] | null;
};

/**
 * Item data.
 */
export type ProtonPassItemData = {
  Metadata: ProtonPassMetadata | null;
  ExtraFields: ProtonPassExtraField[] | null;
  /** login, note, alias, creditCard or identity. */
  Type: string | null;
  Content: ProtonPassContent | null;
};

/**
 * Item metadata.
 */
export type ProtonPassMetadata = {
  Name: string | null;
  Note: string | null;
  ItemUuid: string | null;
};

/**
 * Type-specific content, one flat shape for every item type.
 */
export type ProtonPassContent = {
  ItemUsername: string | null;
  ItemEmail: string | null;
  Password: string | null;
  Urls: (string | null)[] | null;
  AutofillUrls: ProtonPassAutofillUrl[] | null;
  TotpUri: string | null;
  /** The passkeys as raw JSON. */
  Passkeys: JsonObject[];
  CardholderName: string | null;
  Number: string | null;
  VerificationNumber: string | null;
  Pin: string | null;
  ExpirationDate: string | null;
  CardType: number | null;
  FirstName: string | null;
  MiddleName: string | null;
  LastName: string | null;
  FullName: string | null;
  Birthdate: string | null;
  Gender: string | null;
  Email: string | null;
  PhoneNumber: string | null;
  Organization: string | null;
  StreetAddress: string | null;
  Floor: string | null;
  City: string | null;
  County: string | null;
  StateOrProvince: string | null;
  ZipOrPostalCode: string | null;
  CountryOrRegion: string | null;
  SocialSecurityNumber: string | null;
  PassportNumber: string | null;
  LicenseNumber: string | null;
  Website: string | null;
  XHandle: string | null;
  SecondPhoneNumber: string | null;
  Linkedin: string | null;
  Reddit: string | null;
  Facebook: string | null;
  Yahoo: string | null;
  Instagram: string | null;
  Company: string | null;
  JobTitle: string | null;
  PersonalWebsite: string | null;
  WorkPhoneNumber: string | null;
  WorkEmail: string | null;
  /** The custom fields of an identity's personal, address, contact and work details. */
  IdentityExtraFields: ProtonPassExtraField[];
  /** The identity's own sections with their custom fields. */
  IdentityExtraSections: ProtonPassExtraSection[];
  /** The network name of a wifi item. */
  Ssid: string | null;
  /** The security type of a wifi item, as Proton's WifiSecurity number. */
  Security: number | null;
  PublicKey: string | null;
  PrivateKey: string | null;
  /** The sections of a wifi, sshKey or custom item with their custom fields. */
  Sections: ProtonPassExtraSection[];
};

/**
 * A section the user added to an item.
 */
export type ProtonPassExtraSection = {
  SectionName: string | null;
  Fields: ProtonPassExtraField[];
};

/**
 * A login URL with its autofill mode.
 */
export type ProtonPassAutofillUrl = {
  Url: string | null;
  /** One of {@link ProtonPassAutofillModes}. */
  Mode: number | null;
};

/**
 * A custom field.
 */
export type ProtonPassExtraField = {
  FieldName: string | null;
  /** text, hidden, totp or timestamp. */
  Type: string | null;
  Data: ProtonPassExtraFieldData | null;
};

/**
 * Custom field data.
 */
export type ProtonPassExtraFieldData = {
  /** The value of a text or hidden field. */
  Content: string | null;
  /** The otpauth:// URI of a totp field. */
  TotpUri: string | null;
  /** The "yyyy-MM-dd" date of a timestamp field. */
  Timestamp: string | null;
};

/**
 * Read the export root.
 * @param root - The parsed data.json
 * @returns The export
 */
export function parseProtonPassJsonExport(root: unknown): ProtonPassJsonExport {
  const obj = requireObject(root, 'data.json');
  const vaults = new Map<string, ProtonPassVault>();
  const vaultsObj = readObject(obj, 'vaults');
  if (vaultsObj) {
    for (const [vaultId, vault] of Object.entries(vaultsObj)) {
      vaults.set(vaultId, parseProtonPassVault(requireObject(vault, `Vault '${vaultId}'`)));
    }
  }
  return {
    UserId: readString(obj, 'userId'),
    Version: readString(obj, 'version'),
    Encrypted: readBoolean(obj, 'encrypted') ?? false,
    Vaults: vaults,
  };
}

/**
 * Read a vault.
 * @param obj - The vault JSON
 * @returns The vault
 */
function parseProtonPassVault(obj: JsonObject): ProtonPassVault {
  const display = readObject(obj, 'display');
  const items = getProperty(obj, 'items');
  return {
    Name: readString(obj, 'name'),
    Description: readString(obj, 'description'),
    Display: display ? { Color: readNumber(display, 'color') ?? 0, Icon: readNumber(display, 'icon') ?? 0 } : null,
    Folders: readObjectArray(obj, 'folders', parseProtonPassFolder) ?? [],
    Items: Array.isArray(items) ? items : [],
  };
}

/**
 * Read a folder.
 * @param obj - The folder JSON
 * @returns The folder
 */
function parseProtonPassFolder(obj: JsonObject): ProtonPassFolder {
  return { FolderId: readString(obj, 'folderId'), ParentFolderId: readString(obj, 'parentFolderId'), Name: readString(obj, 'name') };
}

/**
 * Read one item envelope.
 * @param element - The item JSON
 * @returns The item
 */
export function parseProtonPassItem(element: unknown): ProtonPassItem {
  const obj = requireObject(element, 'Item');
  return {
    ItemId: readString(obj, 'itemId'),
    ShareId: readString(obj, 'shareId'),
    FolderId: readString(obj, 'folderId'),
    Data: parseProtonPassItemData(readObject(obj, 'data')),
    State: readNumber(obj, 'state'),
    AliasEmail: readString(obj, 'aliasEmail'),
    ContentFormatVersion: readNumber(obj, 'contentFormatVersion'),
    CreateTime: readNumber(obj, 'createTime'),
    ModifyTime: readNumber(obj, 'modifyTime'),
    Pinned: readBoolean(obj, 'pinned') ?? false,
    ShareCount: readNumber(obj, 'shareCount') ?? 0,
    Files: readStringArray(obj, 'files'),
  };
}

/**
 * Read item data.
 * @param obj - The data JSON, or null
 * @returns The data, or null
 */
function parseProtonPassItemData(obj: JsonObject | null): ProtonPassItemData | null {
  if (!obj) {
    return null;
  }
  const metadata = readObject(obj, 'metadata');
  return {
    Metadata: metadata ? { Name: readString(metadata, 'name'), Note: readString(metadata, 'note'), ItemUuid: readString(metadata, 'itemUuid') } : null,
    ExtraFields: readObjectArray(obj, 'extraFields', parseProtonPassExtraField),
    Type: readString(obj, 'type'),
    Content: parseProtonPassContent(readObject(obj, 'content')),
  };
}

/**
 * Read a custom field.
 * @param obj - The field JSON
 * @returns The field
 */
function parseProtonPassExtraField(obj: JsonObject): ProtonPassExtraField {
  const data = readObject(obj, 'data');
  return {
    FieldName: readString(obj, 'fieldName'),
    Type: readString(obj, 'type'),
    Data: data ? { Content: readString(data, 'content'), TotpUri: readString(data, 'totpUri'), Timestamp: readString(data, 'timestamp') } : null,
  };
}

/**
 * Read type-specific content.
 * @param obj - The content JSON, or null
 * @returns The content, or null
 */
function parseProtonPassContent(obj: JsonObject | null): ProtonPassContent | null {
  if (!obj) {
    return null;
  }

  const passkeys = getProperty(obj, 'passkeys');

  return {
    ItemUsername: readString(obj, 'itemUsername'),
    ItemEmail: readString(obj, 'itemEmail') ?? readString(obj, 'username'),
    Password: readString(obj, 'password'),
    Urls: readStringArray(obj, 'urls'),
    AutofillUrls: readObjectArray(obj, 'autofillUrls', parseProtonPassAutofillUrl),
    TotpUri: readString(obj, 'totpUri'),
    Passkeys: Array.isArray(passkeys) ? passkeys.filter(isJsonObject) : [],
    CardholderName: readString(obj, 'cardholderName'),
    Number: readString(obj, 'number'),
    VerificationNumber: readString(obj, 'verificationNumber'),
    Pin: readString(obj, 'pin'),
    ExpirationDate: readString(obj, 'expirationDate'),
    CardType: readNumber(obj, 'cardType'),
    FirstName: readString(obj, 'firstName'),
    MiddleName: readString(obj, 'middleName'),
    LastName: readString(obj, 'lastName'),
    FullName: readString(obj, 'fullName'),
    Birthdate: readString(obj, 'birthdate'),
    Gender: readString(obj, 'gender'),
    Email: readString(obj, 'email'),
    PhoneNumber: readString(obj, 'phoneNumber'),
    Organization: readString(obj, 'organization'),
    StreetAddress: readString(obj, 'streetAddress'),
    Floor: readString(obj, 'floor'),
    City: readString(obj, 'city'),
    County: readString(obj, 'county'),
    StateOrProvince: readString(obj, 'stateOrProvince'),
    ZipOrPostalCode: readString(obj, 'zipOrPostalCode'),
    CountryOrRegion: readString(obj, 'countryOrRegion'),
    SocialSecurityNumber: readString(obj, 'socialSecurityNumber'),
    PassportNumber: readString(obj, 'passportNumber'),
    LicenseNumber: readString(obj, 'licenseNumber'),
    Website: readString(obj, 'website'),
    XHandle: readString(obj, 'xHandle'),
    SecondPhoneNumber: readString(obj, 'secondPhoneNumber'),
    Linkedin: readString(obj, 'linkedin'),
    Reddit: readString(obj, 'reddit'),
    Facebook: readString(obj, 'facebook'),
    Yahoo: readString(obj, 'yahoo'),
    Instagram: readString(obj, 'instagram'),
    Company: readString(obj, 'company'),
    JobTitle: readString(obj, 'jobTitle'),
    PersonalWebsite: readString(obj, 'personalWebsite'),
    WorkPhoneNumber: readString(obj, 'workPhoneNumber'),
    WorkEmail: readString(obj, 'workEmail'),
    IdentityExtraFields: IDENTITY_DETAIL_FIELD_LISTS.flatMap(name => readObjectArray(obj, name, parseProtonPassExtraField) ?? []),
    IdentityExtraSections: readObjectArray(obj, 'extraSections', parseProtonPassExtraSection) ?? [],
    Ssid: readString(obj, 'ssid'),
    Security: readNumber(obj, 'security'),
    PublicKey: readString(obj, 'publicKey'),
    PrivateKey: readString(obj, 'privateKey'),
    Sections: readObjectArray(obj, 'sections', parseProtonPassExtraSection) ?? [],
  };
}

/**
 * Read a section with its custom fields.
 * @param obj - The section JSON
 * @returns The section
 */
function parseProtonPassExtraSection(obj: JsonObject): ProtonPassExtraSection {
  return { SectionName: readString(obj, 'sectionName'), Fields: readObjectArray(obj, 'sectionFields', parseProtonPassExtraField) ?? [] };
}

/**
 * Read a login URL with its autofill mode.
 * @param obj - The URL JSON
 * @returns The URL
 */
function parseProtonPassAutofillUrl(obj: JsonObject): ProtonPassAutofillUrl {
  return { Url: readString(obj, 'url'), Mode: readNumber(obj, 'mode') };
}

/**
 * Whether a vault is the default vault, whose items import into the root folder.
 * @param name - The vault name
 * @returns True for the default vault
 */
export function isProtonPassDefaultVault(name: string | null): boolean {
  return name?.trim().toLowerCase() === DEFAULT_VAULT_NAME;
}

/**
 * Read the note column of a CSV export row for a credit card or identity, which holds its content and note as JSON.
 * @param json - The column text
 * @returns The content and the item note, or null when the column is not a JSON object
 */
export function parseProtonPassCsvNoteContent(json: string | null): { Content: ProtonPassContent; Note: string | null } | null {
  if (isBlank(json)) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(json);
    return isJsonObject(parsed) ? { Content: parseProtonPassContent(parsed)!, Note: readString(parsed, 'note') } : null;
  } catch {
    return null;
  }
}

/**
 * Read the JSON in the autofillUrls column of a CSV export.
 * @param json - The column text
 * @returns The URLs, or null when the column is blank or not a JSON array
 */
export function parseProtonPassAutofillUrls(json: string | null): ProtonPassAutofillUrl[] | null {
  if (isBlank(json)) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter(isJsonObject).map(parseProtonPassAutofillUrl) : null;
  } catch {
    return null;
  }
}

/**
 * The website URLs of a login: from autofillUrls when it has any, else from the Default-only urls.
 * @param autofillUrls - The URLs with their autofill modes
 * @param urls - The Default mode URLs
 * @returns The URLs
 */
export function getProtonPassLoginUrls(autofillUrls: ProtonPassAutofillUrl[] | null, urls: (string | null)[] | null): (string | null)[] {
  if (autofillUrls && autofillUrls.length > 0) {
    return autofillUrls.filter(url => url.Mode !== null && URL_AUTOFILL_MODES.has(url.Mode)).map(url => url.Url);
  }
  return urls ?? [];
}

/** The names of Proton's WifiSecurity values; 0 (unspecified) has none. */
const WIFI_SECURITY_NAMES: Readonly<Record<number, string>> = { 1: 'WPA', 2: 'WPA2', 3: 'WPA3', 4: 'WEP' };

/**
 * Fill a credential from the content of a creditCard, identity, wifi, sshKey or custom item.
 * @param credential - The credential to fill
 * @param type - The item type
 * @param content - The item content
 */
export function applyProtonPassContent(credential: ImportedCredential, type: string | null, content: ProtonPassContent): void {
  switch (type?.toLowerCase()) {
    case 'creditcard':
      credential.Creditcard = {
        CardholderName: nullIfBlank(content.CardholderName),
        Number: nullIfBlank(content.Number),
        Cvv: nullIfBlank(content.VerificationNumber),
        Pin: nullIfBlank(content.Pin),
        ...parseExpirationDate(content.ExpirationDate),
      };
      break;
    case 'identity':
      applyIdentity(credential, content);
      break;
    case 'wifi':
      credential.Wifi = { Ssid: nullIfBlank(content.Ssid), Password: nullIfBlank(content.Password) };
      addCustomField(credential, 'Security', WIFI_SECURITY_NAMES[content.Security ?? 0]);
      break;
    case 'sshkey':
      addCustomField(credential, 'Public key', content.PublicKey);
      addCustomField(credential, 'Private key', content.PrivateKey, FieldTypes.Hidden);
      break;
  }
  for (const section of content.Sections) {
    addCustomFieldSection(credential, section.SectionName, () => addProtonPassExtraFields(credential, section.Fields));
  }
}

/**
 * Split a Proton Pass expiration, written as "YYYY-MM" (or "MMYY" by older versions), into month and year.
 * @param expirationDate - The expiration text
 * @returns The month and year, empty when the format is not recognised
 */
function parseExpirationDate(expirationDate: string | null): Pick<ImportedCreditcard, 'ExpiryMonth' | 'ExpiryYear'> {
  const value = expirationDate?.trim() ?? '';
  const yearMonth = /^(\d{4})-(\d{1,2})$/.exec(value);
  if (yearMonth) {
    return { ExpiryYear: yearMonth[1], ExpiryMonth: yearMonth[2].padStart(2, '0') };
  }
  const monthYear = /^(\d{2})(\d{2})$/.exec(value);
  return monthYear ? { ExpiryMonth: monthYear[1], ExpiryYear: `20${monthYear[2]}` } : {};
}

/**
 * Take the fields of an identity. Without first and last name the full name splits on its first space; fields the
 * identity type has no slot for become custom fields.
 * @param credential - The credential to fill
 * @param content - The identity content
 */
function applyIdentity(credential: ImportedCredential, content: ProtonPassContent): void {
  const hasName = !isBlank(content.FirstName) || !isBlank(content.LastName);
  const name = hasName ? { FirstName: nullIfBlank(content.FirstName), LastName: nullIfBlank(content.LastName) } : splitFullName(content.FullName);
  const birthDate = DATE_ONLY_PATTERN.test(content.Birthdate?.trim() ?? '') ? parseCalendarDate(content.Birthdate) : null;
  const company = nullIfBlank(content.Company) ?? nullIfBlank(content.Organization);

  credential.Identity = {
    ...name,
    MiddleName: nullIfBlank(content.MiddleName),
    BirthDate: birthDate,
    Gender: nullIfBlank(content.Gender),
    Company: company,
    Email: nullIfBlank(content.Email),
    Phone: nullIfBlank(content.PhoneNumber),
    AddressLine1: nullIfBlank(content.StreetAddress),
    AddressLine2: nullIfBlank(content.Floor),
    PostalCode: nullIfBlank(content.ZipOrPostalCode),
    City: nullIfBlank(content.City),
    State: nullIfBlank(content.StateOrProvince),
    Country: nullIfBlank(content.CountryOrRegion),
    NationalId: nullIfBlank(content.SocialSecurityNumber),
    PassportNumber: nullIfBlank(content.PassportNumber),
    LicenseNumber: nullIfBlank(content.LicenseNumber),
  };

  const fullName = content.FullName?.trim() ?? '';
  const nameParts = [[content.FirstName, content.MiddleName, content.LastName], [content.FirstName, content.LastName]];
  if (hasName && !nameParts.some(parts => nonBlank(parts).join(' ') === fullName)) {
    addCustomField(credential, 'Full name', content.FullName);
  }
  if (!birthDate) {
    addCustomField(credential, 'Birthdate', content.Birthdate);
  }
  if (company !== nullIfBlank(content.Organization)) {
    addCustomField(credential, 'Organization', content.Organization);
  }
  addCustomField(credential, 'County', content.County);
  addCustomField(credential, 'Website', content.Website, FieldTypes.URL);
  addCustomField(credential, 'X handle', content.XHandle);
  addCustomField(credential, 'Second phone number', content.SecondPhoneNumber, FieldTypes.Phone);
  addCustomField(credential, 'LinkedIn', content.Linkedin);
  addCustomField(credential, 'Reddit', content.Reddit);
  addCustomField(credential, 'Facebook', content.Facebook);
  addCustomField(credential, 'Yahoo', content.Yahoo);
  addCustomField(credential, 'Instagram', content.Instagram);
  addCustomField(credential, 'Job title', content.JobTitle);
  addCustomField(credential, 'Personal website', content.PersonalWebsite, FieldTypes.URL);
  addCustomField(credential, 'Work phone number', content.WorkPhoneNumber, FieldTypes.Phone);
  addCustomField(credential, 'Work email', content.WorkEmail, FieldTypes.Email);
  addProtonPassExtraFields(credential, content.IdentityExtraFields);
  for (const section of content.IdentityExtraSections) {
    addCustomFieldSection(credential, section.SectionName, () => addProtonPassExtraFields(credential, section.Fields));
  }
}

/**
 * Add the custom fields that have a value.
 * @param credential - The credential to fill
 * @param fields - The fields
 */
function addProtonPassExtraFields(credential: ImportedCredential, fields: ProtonPassExtraField[]): void {
  for (const field of fields) {
    const value = protonPassExtraFieldValue(field);
    if (value !== null) {
      addCustomField(credential, field.FieldName, value, protonPassExtraFieldType(field.Type?.toLowerCase(), value));
    }
  }
}

/**
 * The value of a custom field: its text, TOTP URI or date.
 * @param field - The field
 * @returns The value, or null when blank
 */
export function protonPassExtraFieldValue(field: ProtonPassExtraField): string | null {
  return nullIfBlank(field.Data?.Content ?? field.Data?.TotpUri ?? field.Data?.Timestamp ?? null);
}

/**
 * The AliasVault type of a custom field: a TOTP secret is hidden, and a timestamp that is not a real "yyyy-MM-dd" date stays text.
 * @param type - The Proton Pass field type, lowercase
 * @param value - The field value
 * @returns The field type
 */
export function protonPassExtraFieldType(type: string | undefined, value: string): FieldType {
  if (type === 'hidden' || type === 'totp') {
    return FieldTypes.Hidden;
  }
  return type === 'timestamp' && DATE_ONLY_PATTERN.test(value) && parseCalendarDate(value) ? FieldTypes.Date : FieldTypes.Text;
}
