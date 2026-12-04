import { FieldTypes, ItemTypes, type ItemType } from '@aliasvault/models/vault';

import { isBlank } from '../../../shared/StringUtils';
import { twoFactorCode } from '../../models/ImportedTwoFactorCode';
import { addCustomField } from '../../readers/ArchiveImport';
import { parseCsvRows } from '../../readers/CsvParser';
import { parseCalendarDate, parseUrls, type DayMonthFormat } from '../../readers/FieldParsers';

import type { ImportedCredential } from '../../models/ImportedCredential';
import type { ImportedCreditcard } from '../../models/ImportedCreditcard';

/**
 * A name/value pair of an Enpass row.
 */
type EnpassPair = {
  label: string;
  value: string;
  sensitive: boolean;
  section: string | null;
  repeated: boolean;
};

/**
 * The fields of one Enpass row, looked up case-insensitively.
 */
class EnpassFields {
  /** Lower case field names to values; the first occurrence of a name wins. */
  public readonly values = new Map<string, string>();

  /** Every pair with a value, in row order. */
  private readonly pairs: EnpassPair[] = [];

  /** The lower case names a lookup returned a value for. */
  private readonly read = new Set<string>();

  /**
   * Collect the name/value pairs that follow the item name. Pairs with an empty name or value are skipped, and a
   * leading asterisk (Enpass's marker for sensitive fields) is dropped from the name.
   * @param fields - The row's fields, starting with the item name
   */
  public constructor(fields: string[]) {
    let section: string | null = null;
    for (let i = 1; i < fields.length - 1; i += 2) {
      const rawName = fields[i].trim();
      const label = rawName.replace(/^\*/, '');
      const name = label.toLowerCase();
      if (name.length === 0) {
        continue;
      }
      if (isBlank(fields[i + 1])) {
        // A name in capitals without a value is a section header.
        section = label === label.toUpperCase() && label !== name ? label : section;
        continue;
      }
      this.pairs.push({ label, value: fields[i + 1], sensitive: rawName.startsWith('*'), section, repeated: this.values.has(name) });
      if (!this.values.has(name)) {
        this.values.set(name, fields[i + 1]);
      }
    }
  }

  /**
   * The pairs no lookup returned, which includes every repeat of a name, in row order.
   * @returns The pairs
   */
  public unread(): EnpassPair[] {
    return this.pairs.filter(pair => pair.repeated || !this.read.has(pair.label.toLowerCase()));
  }

  /**
   * Whether a field is present.
   * @param name - The field name
   * @returns True when present
   */
  public has(name: string): boolean {
    return this.values.has(name.toLowerCase());
  }

  /**
   * The value of the first of the names that is present.
   * @param names - The field names to try, in order
   * @returns The value, or null
   */
  public first(...names: string[]): string | null {
    for (const name of names) {
      const value = this.values.get(name.toLowerCase());
      if (value !== undefined) {
        this.read.add(name.toLowerCase());
        return value;
      }
    }
    return null;
  }
}

/** Fields that have no credential property of their own and are kept in the notes as "Name: value". */
const NOTE_FIELDS = ['Note', 'Notes', 'Security question', 'Security answer', 'Secret question', 'Secret answer'];

/** Birth date layouts tried after YYYY-MM-DD: month first as US exports write it, then day first. */
const BIRTH_DATE_FORMATS: readonly DayMonthFormat[] = ['MM-dd-yyyy', 'MM/dd/yyyy', 'dd-MM-yyyy', 'dd/MM/yyyy'];

/**
 * Import an Enpass CSV export. Enpass writes no header row: each row is the item name followed by alternating
 * field name and value pairs, and the item type follows from the name and the fields present.
 * @param fileContent - The CSV file content
 * @returns The imported credentials
 */
export function importEnpassCsv(fileContent: string): ImportedCredential[] {
  return parseCsvRows(fileContent).filter(row => row.length > 0).map(parseRow);
}

/**
 * Parse one Enpass row.
 * @param row - The row's fields
 * @returns The credential
 */
function parseRow(row: string[]): ImportedCredential {
  const itemName = row[0];
  const fields = new EnpassFields(row);
  const itemType = determineItemType(itemName, fields);

  const credential: ImportedCredential = {
    ServiceName: itemName,
    ItemType: itemType,
    Username: fields.first('Username', 'Login', 'E-mail'),
    Password: fields.first('Password', 'Login password'),
    Email: fields.first('E-mail', 'Email'),
    // A secure note row holds only the name and the note text.
    Notes: itemType === ItemTypes.Note && row.length === 2 ? row[1] : buildNotes(fields),
    ServiceUrls: parseUrls(fields.first('Website', 'URL')),
    TwoFactorCodes: twoFactorCode(fields.first('One-time code', 'TOTP', 'OTP')),
    Creditcard: itemType === ItemTypes.CreditCard ? parseCreditCard(fields) : undefined,
  };
  if (itemType === ItemTypes.Identity) {
    applyIdentity(credential, fields);
  }
  return credential;
}

/**
 * Determine the item type from the item name and the fields present.
 * @param itemName - The item name
 * @param fields - The row's fields
 * @returns The item type
 */
function determineItemType(itemName: string, fields: EnpassFields): ItemType {
  const name = itemName.toLowerCase();
  if (name.includes('credit card') || name.includes('creditcard') || fields.has('CVC') || fields.has('Cardholder')) {
    return ItemTypes.CreditCard;
  }
  if (name === 'identity' || fields.has('First name') || fields.has('Social Security Number')) {
    return ItemTypes.Identity;
  }
  if (name === 'securenote' || name === 'secure note' || name === 'note') {
    return ItemTypes.Note;
  }
  return ItemTypes.Login;
}

/**
 * Build the notes from the fields that do not map to a credential property.
 * @param fields - The row's fields
 * @returns The notes, or null
 */
function buildNotes(fields: EnpassFields): string | null {
  const notes = NOTE_FIELDS.filter(name => fields.has(name)).map(name => `${name}: ${fields.first(name)}`);
  for (const name of [...fields.values.keys()].filter(key => key.endsWith('notes'))) {
    notes.push(fields.first(name) ?? '');
  }
  return notes.length > 0 ? notes.join('\n') : null;
}

/**
 * Parse the credit card fields. The expiry is MM/YY or MM/YYYY; a four-digit year keeps its last two digits.
 * @param fields - The row's fields
 * @returns The credit card
 */
function parseCreditCard(fields: EnpassFields): ImportedCreditcard {
  const card: ImportedCreditcard = {
    CardholderName: fields.first('Cardholder', 'Cardholder Name', 'Name on Card'),
    Number: fields.first('Number', 'Card Number'),
    Cvv: fields.first('CVC', 'CVV', 'Security Code'),
    Pin: fields.first('PIN'),
  };

  const parts = fields.first('Expiry date', 'Expiry', 'Expires', 'Valid thru')?.split('/') ?? [];
  if (parts.length === 2) {
    const year = parts[1].trim();
    card.ExpiryMonth = parts[0].trim();
    card.ExpiryYear = year.length === 4 ? year.substring(2) : year;
  }

  return card;
}

/**
 * Take the identity fields. A row repeats the address field names for the work address, so the first (home) address
 * fills the identity; the fields left over become custom fields, a repeated name prefixed with its section.
 * @param credential - The credential to fill
 * @param fields - The row's fields
 */
function applyIdentity(credential: ImportedCredential, fields: EnpassFields): void {
  credential.Identity = {
    FirstName: fields.first('First name', 'Firstname'),
    MiddleName: fields.first('Middle name'),
    LastName: fields.first('Last name', 'Lastname'),
    Gender: fields.first('Gender'),
    Company: fields.first('Company', 'Organization'),
    Email: fields.first('E-mail', 'Email'),
    Phone: fields.first('Phone number', 'Phone'),
    AddressLine1: fields.first('Street', 'Address'),
    PostalCode: fields.first('ZIP', 'Postal code'),
    City: fields.first('City'),
    State: fields.first('State'),
    Country: fields.first('Country'),
    NationalId: fields.first('Social Security Number'),
  };

  const birthDate = fields.first('Birth date', 'Birthdate', 'Birthday', 'Date of birth');
  credential.Identity.BirthDate = parseCalendarDate(birthDate, BIRTH_DATE_FORMATS);
  if (!credential.Identity.BirthDate) {
    addCustomField(credential, 'Birth date', birthDate);
  }

  for (const pair of fields.unread()) {
    const section = pair.repeated && pair.section ? `${pair.section.charAt(0)}${pair.section.substring(1).toLowerCase()}: ` : '';
    addCustomField(credential, `${section}${pair.label}`, pair.value, pair.sensitive ? FieldTypes.Hidden : FieldTypes.Text);
  }
}
