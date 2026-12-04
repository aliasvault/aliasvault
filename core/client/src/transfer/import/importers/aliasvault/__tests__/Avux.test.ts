import { FieldKey, ItemTypes } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { convertToItems, fieldValuesOf, itemByName, readFixtureBytes } from '../../../__tests__/testHelpers';
import { AvuxImportService } from '../AvuxImportService';

describe('AvuxImportService', () => {
  it('imports the reference .avux fixture', () => {
    const imported = AvuxImportService.importFromAvux(readFixtureBytes(import.meta.dirname, 'aliasvault.avux'));
    expect(imported.length).toBeGreaterThan(0);
    expect(imported.every(c => c.CreatedAt instanceof Date && !isNaN(c.CreatedAt.getTime()))).toBe(true);
  });

  it('imports every field of an identity, and an identity with only a name', () => {
    const items = convertToItems(AvuxImportService.importFromAvux(readFixtureBytes(import.meta.dirname, 'aliasvault.avux')));

    const full = itemByName(items, 'Full Identity');
    expect(full.ItemType).toBe(ItemTypes.Identity);
    expect(fieldValuesOf(full)).toEqual({
      [FieldKey.IdentityFirstName]: 'Firstname',
      [FieldKey.IdentityMiddleName]: 'Middlename',
      [FieldKey.IdentityLastName]: 'Lastname',
      [FieldKey.IdentityBirthdate]: '1970-01-01',
      [FieldKey.IdentityGender]: 'Male',
      [FieldKey.IdentityCompany]: 'Company',
      [FieldKey.IdentityEmail]: 'Email',
      [FieldKey.IdentityPhone]: 'Phone',
      [FieldKey.IdentityAddressLine1]: 'Address1',
      [FieldKey.IdentityAddressLine2]: 'Address2',
      [FieldKey.IdentityPostalCode]: 'Postalcode1',
      [FieldKey.IdentityCity]: 'City1',
      [FieldKey.IdentityState]: 'State1',
      [FieldKey.IdentityCountry]: 'NL',
    });

    const empty = itemByName(items, 'Empty Identity');
    expect(empty.ItemType).toBe(ItemTypes.Identity);
    expect(fieldValuesOf(empty)).toEqual({ [FieldKey.IdentityFirstName]: 'Firstname', [FieldKey.IdentityLastName]: 'Lastname' });
  });
});
