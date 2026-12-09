import { FieldKey, FieldTypes, ItemTypes, TOTP_DEFAULT_ALGORITHM, TOTP_DEFAULT_DIGITS, TOTP_DEFAULT_PERIOD } from '@aliasvault/models/vault';
import { describe, expect, it, vi } from 'vitest';

import { convertToItems, itemByName, fieldValuesOf, utc } from '../../__tests__/testHelpers';
import { addCustomField, addCustomFieldSection } from '../../readers/ArchiveImport';
import { withCustomFieldSection } from '../ItemConverter';

import type { ItemEntity } from '../../../shared/VaultEntities';
import type { ImportedCredential } from '../../models/ImportedCredential';

/**
 * The custom fields of an item in display order as "label=value", a section as "[label]".
 * @param item - The item
 * @returns The fields
 */
function customFieldsInOrder(item: ItemEntity): string[] {
  return item.FieldValues.filter(fieldValue => fieldValue.FieldDefinition).sort((a, b) => a.Weight - b.Weight).map(({ FieldDefinition: definition, Value }) => definition?.FieldType === FieldTypes.Section ? `[${definition.Label}]` : `${definition?.Label}=${Value}`);
}

describe('convertToItem', () => {
  it('keeps the TOTP parameters of an imported otpauth URI', () => {
    const credentials: ImportedCredential[] = [
      { ServiceName: 'Sha512Service', TwoFactorCodes: [{ Secret: 'otpauth://totp/Sha512Service:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Sha512Service&algorithm=SHA512&digits=8&period=60' }] },
      { ServiceName: 'PlainService', TwoFactorCodes: [{ Secret: 'JBSWY3DPEHPK3PXP' }] },
      { ServiceName: 'UppercaseScheme', TwoFactorCodes: [{ Secret: 'OTPAUTH://TOTP/Example:me?secret=JBSWY3DPEHPK3PXP&issuer=Example&algorithm=SHA256' }] },
      { ServiceName: 'NamedCode', TwoFactorCodes: [{ Secret: 'otpauth://totp/Example:me?secret=JBSWY3DPEHPK3PXP&issuer=Example', Name: ' Work phone ' }] },
    ];

    const items = convertToItems(credentials);

    const withParameters = itemByName(items, 'Sha512Service').TotpCodes[0];
    const withDefaults = itemByName(items, 'PlainService').TotpCodes[0];
    expect(withParameters.Algorithm).toBe('SHA512');
    expect(withParameters.Digits).toBe(8);
    expect(withParameters.Period).toBe(60);
    expect(withDefaults.Algorithm).toBe(TOTP_DEFAULT_ALGORITHM);
    expect(withDefaults.Digits).toBe(TOTP_DEFAULT_DIGITS);
    expect(withDefaults.Period).toBe(TOTP_DEFAULT_PERIOD);
    expect(itemByName(items, 'UppercaseScheme').TotpCodes[0]).toMatchObject({ Name: 'Example: me', SecretKey: 'JBSWY3DPEHPK3PXP', Algorithm: 'SHA256' });
    expect(itemByName(items, 'NamedCode').TotpCodes[0]).toMatchObject({ Name: 'Work phone', SecretKey: 'JBSWY3DPEHPK3PXP' });
  });

  it('skips an invalid TOTP secret and keeps the item', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const items = convertToItems([{ ServiceName: 'Invalid', Username: 'user', TwoFactorCodes: [{ Secret: 'NOT!BASE32' }] }]);

      expect(itemByName(items, 'Invalid').TotpCodes).toEqual([]);
      expect(consoleWarn).toHaveBeenCalledTimes(1);
    } finally {
      consoleWarn.mockRestore();
    }
  });

  it('assigns folders when converting to items', () => {
    const credentials: ImportedCredential[] = [
      { ServiceName: 'Test Service', FolderPath: 'Work/Projects', Username: 'user1', Password: 'pass1' },
      { ServiceName: 'Test Service 2', FolderPath: 'Personal', Username: 'user2', Password: 'pass2' },
      { ServiceName: 'No Folder', Username: 'user3', Password: 'pass3' },
    ];
    const folderMapping = new Map([['Work/Projects', crypto.randomUUID()], ['Personal', crypto.randomUUID()]]);

    const items = convertToItems(credentials, folderMapping);

    expect(items[0].FolderId).toBe(folderMapping.get('Work/Projects'));
    expect(items[1].FolderId).toBe(folderMapping.get('Personal'));
    expect(items[2].FolderId).toBeNull();
  });

  it('keeps what an identity has no field for as custom fields, labelled as the app labels the field, and leaves out passkeys', () => {
    const passkey = { RpId: 'example.com', PublicKey: '{}', PrivateKey: '{}', DisplayName: 'Example' };
    const credential: ImportedCredential = {
      ServiceName: 'Me',
      ItemType: ItemTypes.Identity,
      Username: 'user',
      Password: 'pw',
      Email: 'login@example.com',
      ServiceUrls: ['https://example.com'],
      TwoFactorCodes: [{ Secret: 'JBSWY3DPEHPK3PXP' }],
      Passkeys: [passkey],
      Alias: { FirstName: 'Alias' },
      Notes: 'Note',
      Identity: { FirstName: 'Jane', BirthDate: utc(1990, 2, 3), Email: 'jane@example.com', NationalId: '123456782' },
    };

    const item = convertToItems([credential])[0];

    expect(item.ItemType).toBe(ItemTypes.Identity);
    expect(fieldValuesOf(item)).toEqual({
      [FieldKey.IdentityFirstName]: 'Jane',
      [FieldKey.IdentityBirthdate]: '1990-02-03',
      [FieldKey.IdentityEmail]: 'jane@example.com',
      'National ID Number': '123456782',
      'First Name': 'Alias',
      'Username': 'user',
      'Password': 'pw',
      'Email': 'login@example.com',
      'Website URL': 'https://example.com',
      'TOTP': 'JBSWY3DPEHPK3PXP',
      [FieldKey.NotesContent]: 'Note',
    });
    const hidden = item.FieldValues.filter(field => field.FieldDefinition?.IsHidden).map(field => field.FieldDefinition?.Label);
    expect(hidden).toEqual(['National ID Number', 'Password', 'TOTP']);
    expect(item.TotpCodes).toEqual([]);
    expect(item.Passkeys).toEqual([]);
  });

  it('maps gender spellings to the gender options, a country to its code and takes the email of the credential', () => {
    const items = convertToItems([
      { ServiceName: 'Passport', ItemType: ItemTypes.Identity, Email: 'me@example.com', Username: 'me@example.com', Identity: { Gender: 'X', Country: 'nl' } },
      { ServiceName: 'Free text', ItemType: ItemTypes.Identity, Identity: { Gender: ' Genderqueer ', Country: 'Netherlands' } },
      { ServiceName: 'Alias', Alias: { FirstName: 'Ann', Gender: 'f' } },
      { ServiceName: 'Unknown country', ItemType: ItemTypes.Identity, Identity: { Country: ' Atlantis ' } },
    ]);

    expect(fieldValuesOf(items[0])).toEqual({ [FieldKey.IdentityGender]: 'Other', [FieldKey.IdentityCountry]: 'NL', [FieldKey.IdentityEmail]: 'me@example.com' });
    expect(fieldValuesOf(items[1])).toEqual({ [FieldKey.IdentityGender]: 'Genderqueer', [FieldKey.IdentityCountry]: 'NL' });
    expect(fieldValuesOf(items[2])).toEqual({ [FieldKey.AliasFirstName]: 'Ann', [FieldKey.AliasGender]: 'Female' });
    expect(fieldValuesOf(items[3])).toEqual({ [FieldKey.IdentityCountry]: 'Atlantis' });
  });

  it('makes a credential without a type an identity when it carries identity data', () => {
    const items = convertToItems([{ ServiceName: 'Identity', Identity: { LastName: 'Doe' } }, { ServiceName: 'Empty', Identity: { FirstName: '' } }]);

    expect(items.map(item => item.ItemType)).toEqual([ItemTypes.Identity, ItemTypes.Login]);
  });

  it('stores the custom fields outside a section first, then each section of the source with its fields', () => {
    const credential: ImportedCredential = { ServiceName: 'Sections' };
    addCustomFieldSection(credential, 'Bank', () => addCustomField(credential, 'IBAN', 'NL00BANK0123456789'));
    addCustomField(credential, 'PIN', '1234');
    addCustomFieldSection(credential, 'Empty', () => addCustomField(credential, 'Blank', ''));
    addCustomFieldSection(credential, '', () => addCustomField(credential, 'Untitled', 'kept outside'));

    expect(customFieldsInOrder(convertToItems([credential])[0])).toEqual(['PIN=1234', 'Untitled=kept outside', '[Bank]', 'IBAN=NL00BANK0123456789']);
  });
});

describe('withCustomFieldSection', () => {
  it('puts the custom fields above the first section under a new first section', () => {
    const credential: ImportedCredential = { ServiceName: 'Sections' };
    addCustomField(credential, 'PIN', '1234');
    addCustomFieldSection(credential, 'Bank', () => addCustomField(credential, 'IBAN', 'NL00BANK0123456789'));

    expect(customFieldsInOrder(withCustomFieldSection(convertToItems([credential])[0], 'Custom Fields'))).toEqual(['[Custom Fields]', 'PIN=1234', '[Bank]', 'IBAN=NL00BANK0123456789']);
  });

  it('leaves an item that starts with a section or has no custom fields as it is', () => {
    const sectioned: ImportedCredential = { ServiceName: 'Sectioned' };
    addCustomFieldSection(sectioned, 'Bank', () => addCustomField(sectioned, 'IBAN', 'NL00BANK0123456789'));
    const [withSection, withoutCustomFields] = convertToItems([sectioned, { ServiceName: 'Plain', Username: 'jane' }]);

    expect(withCustomFieldSection(withSection, 'Custom Fields')).toBe(withSection);
    expect(withCustomFieldSection(withoutCustomFields, 'Custom Fields')).toBe(withoutCustomFields);
  });
});
