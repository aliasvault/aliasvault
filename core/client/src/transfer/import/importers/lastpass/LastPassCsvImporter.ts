import { ItemTypes } from '@aliasvault/models/vault';

import { isBlank, nullIfBlank } from '../../../shared/StringUtils';
import { twoFactorCode } from '../../models/ImportedTwoFactorCode';
import { addCustomField } from '../../readers/ArchiveImport';
import { readImportCsv } from '../../readers/CsvImport';
import { optionalText, text } from '../../readers/CsvRecordMapper';
import { parseUrls } from '../../readers/FieldParsers';

import type { ImportedCredential } from '../../models/ImportedCredential';
import type { ImportedCreditcard } from '../../models/ImportedCreditcard';
import type { ImportedWifi } from '../../models/ImportedWifi';

const COLUMNS = {
  url: optionalText,
  username: optionalText,
  password: optionalText,
  totp: optionalText,
  extra: optionalText,
  name: text,
  grouping: optionalText,
};

/** LastPass writes "http://sn" as the URL of a secure note and "http://" for an entry without one. */
const SECURE_NOTE_URL = 'http://sn';
const EMPTY_URL = 'http://';

/** Month names as LastPass writes them in the "Expiration Date" line of a credit card note ("May,2028"). */
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Lines LastPass writes in every typed note that describe the note, not its content. */
const NOTE_METADATA_KEYS = new Set(['NoteType', 'Language']);

/**
 * Import a LastPass CSV export.
 * @param fileContent - The CSV file content
 * @returns The imported credentials
 */
export function importLastPassCsv(fileContent: string): ImportedCredential[] {
  return readImportCsv(fileContent, COLUMNS).filter(record => !isBlank(record.name)).map((record): ImportedCredential => {
    const credential: ImportedCredential = {
      ServiceName: record.name,
      ServiceUrls: record.url === EMPTY_URL || record.url === SECURE_NOTE_URL ? null : parseUrls(record.url),
      Username: record.username,
      Password: record.password,
      TwoFactorCodes: twoFactorCode(record.totp),
      Notes: record.extra,
      FolderPath: nullIfBlank(record.grouping),
    };

    if (record.extra?.includes('NoteType:Credit Card')) {
      credential.ItemType = ItemTypes.CreditCard;
      credential.Creditcard = parseCreditcard(record.extra);
      credential.Notes = extractCreditcardNotes(record.extra);
    } else if (record.extra?.includes('NoteType:Wi-Fi Password')) {
      credential.ItemType = ItemTypes.Wifi;
      credential.Wifi = parseWifi(record.extra, credential);
      credential.Notes = extractWifiNotes(record.extra);
    } else if (record.url === SECURE_NOTE_URL && !record.username && !record.password) {
      credential.ItemType = ItemTypes.Note;
    }

    return credential;
  });
}

/**
 * Parse the card fields out of a credit card note's "Key:Value" lines.
 * @param notes - The credit card note
 * @returns The credit card
 */
function parseCreditcard(notes: string): ImportedCreditcard {
  const card: ImportedCreditcard = {};

  for (const line of notes.split(/[\r\n]+/)) {
    const colonIndex = line.indexOf(':');
    const key = line.substring(0, colonIndex).trim();
    const value = line.substring(colonIndex + 1).trim();
    if (colonIndex <= 0 || value.length === 0) {
      continue;
    }

    switch (key) {
      case 'Name on Card':
        card.CardholderName = value;
        break;
      case 'Number':
        card.Number = value;
        break;
      case 'Security Code':
        card.Cvv = value;
        break;
      case 'Expiration Date': {
        const parts = value.split(',');
        if (parts.length === 2) {
          const month = MONTHS.indexOf(parts[0].trim().toLowerCase()) + 1;
          card.ExpiryMonth = month > 0 ? String(month).padStart(2, '0') : null;
          card.ExpiryYear = parts[1].trim();
        }
        break;
      }
    }
  }

  return card;
}

/**
 * Parse the network name and password out of a Wi-Fi note's "Key:Value" lines; its other filled lines become custom fields.
 * @param notes - The Wi-Fi note
 * @param credential - The credential that gets the custom fields
 * @returns The Wi-Fi network
 */
function parseWifi(notes: string, credential: ImportedCredential): ImportedWifi {
  const wifi: ImportedWifi = {};
  for (const line of notes.split(/[\r\n]+/)) {
    const colonIndex = line.indexOf(':');
    const key = line.substring(0, colonIndex).trim();
    const value = line.substring(colonIndex + 1).trim();
    if (key === 'Notes') {
      break;
    }
    if (colonIndex <= 0 || value.length === 0 || NOTE_METADATA_KEYS.has(key)) {
      continue;
    }

    if (key === 'SSID') {
      wifi.Ssid = value;
    } else if (key === 'Password') {
      wifi.Password = value;
    } else {
      addCustomField(credential, key, value);
    }
  }

  return wifi;
}

/**
 * Extract the free-text part of a credit card note, everything from the "Notes:" line.
 * @param notes - The credit card note
 * @returns The notes, or null when there are none
 */
function extractCreditcardNotes(notes: string): string | null {
  const lines = notes.split(/[\r\n]+/).filter(line => line.length > 0);
  const start = lines.findIndex(line => line.startsWith('Notes:'));
  if (start < 0) {
    return null;
  }

  const noteLines = [lines[start].substring('Notes:'.length).trim(), ...lines.slice(start + 1)].filter((line, index) => index > 0 || line.length > 0);
  return noteLines.length > 0 ? noteLines.join('\n') : null;
}

/**
 * Extract the free-text part of a Wi-Fi note, everything from the "Notes:" line as in a credit card note.
 * @param notes - The Wi-Fi note
 * @returns The notes, or null when there are none
 */
function extractWifiNotes(notes: string): string | null {
  return extractCreditcardNotes(notes);
}
