import { ItemTypes } from '@aliasvault/models/vault';

import { isBlank, nonBlank, nullIfBlank } from '../../../shared/StringUtils';
import { readImportCsv } from '../../readers/CsvImport';
import { optionalText, text } from '../../readers/CsvRecordMapper';
import { mapItemType, parseUrls, splitFullName } from '../../readers/FieldParsers';

import type { ImportedCredential } from '../../models/ImportedCredential';
import type { ImportedCreditcard } from '../../models/ImportedCreditcard';
import type { ImportedIdentity } from '../../models/ImportedIdentity';
import type { CsvRecord } from '../../readers/CsvRecordMapper';

const COLUMNS = {
  name: text,
  url: text,
  username: text,
  password: text,
  note: optionalText,
  cardholdername: optionalText,
  cardnumber: optionalText,
  cvc: optionalText,
  pin: optionalText,
  expirydate: optionalText,
  zipcode: optionalText,
  folder: optionalText,
  full_name: optionalText,
  phone_number: optionalText,
  email: optionalText,
  address1: optionalText,
  address2: optionalText,
  city: optionalText,
  country: optionalText,
  state: optionalText,
  type: optionalText,
  custom_fields: optionalText,
};

const ITEM_TYPES = {
  password: ItemTypes.Login,
  note: ItemTypes.Note,
  credit_card: ItemTypes.CreditCard,
  identity: ItemTypes.Identity,
};

/**
 * Import a NordPass CSV export.
 * @param fileContent - The CSV file content
 * @returns The imported credentials
 */
export function importNordPassCsv(fileContent: string): ImportedCredential[] {
  return readImportCsv(fileContent, COLUMNS).filter(record => record.type?.toLowerCase() !== 'folder').map(record => {
    const hasCard = nonBlank([record.cardnumber, record.cardholdername, record.cvc, record.expirydate]).length > 0;
    const notes = isBlank(record.custom_fields) ? record.note : nonBlank([record.note]).concat(record.custom_fields).join('\n');
    const itemType = mapItemType(record.type, ITEM_TYPES) ?? (hasCard ? ItemTypes.CreditCard : null);

    return {
      ServiceName: record.name,
      ServiceUrls: parseUrls(record.url),
      Email: record.email,
      Username: record.username,
      Password: record.password,
      Notes: notes,
      FolderPath: nullIfBlank(record.folder),
      ItemType: itemType,
      Creditcard: hasCard ? { CardholderName: record.cardholdername, Number: record.cardnumber, Cvv: record.cvc, Pin: record.pin, ...parseExpiryDate(record.expirydate) } : null,
      Identity: itemType === ItemTypes.Identity ? readIdentity(record) : null,
    };
  });
}

/**
 * Read the identity columns of a row; the full name splits on its first space.
 * @param record - The row
 * @returns The identity
 */
function readIdentity(record: CsvRecord<typeof COLUMNS>): ImportedIdentity {
  return {
    ...splitFullName(record.full_name),
    Email: nullIfBlank(record.email),
    Phone: nullIfBlank(record.phone_number),
    AddressLine1: nullIfBlank(record.address1),
    AddressLine2: nullIfBlank(record.address2),
    PostalCode: nullIfBlank(record.zipcode),
    City: nullIfBlank(record.city),
    State: nullIfBlank(record.state),
    Country: nullIfBlank(record.country),
  };
}

/**
 * Parse a NordPass expiry date, written as "MM/YYYY", "MM/YY" or "MMYYYY", into month and year.
 * @param expiryDate - The expiry date text
 * @returns The month and year, empty when the format is not recognised
 */
function parseExpiryDate(expiryDate: string | null): Pick<ImportedCreditcard, 'ExpiryMonth' | 'ExpiryYear'> {
  if (expiryDate?.includes('/')) {
    const parts = expiryDate.split('/');
    return parts.length === 2 ? { ExpiryMonth: parts[0].trim().padStart(2, '0'), ExpiryYear: parts[1].trim() } : {};
  }
  if (expiryDate?.length === 6) {
    return { ExpiryMonth: expiryDate.substring(0, 2), ExpiryYear: expiryDate.substring(2) };
  }
  return {};
}
