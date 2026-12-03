import { englishTranslations, getTranslation } from '@aliasvault/i18n';
import { ItemTypes, SystemFieldRegistry, getFieldLabelKey } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { getRemovedByTypeChange } from '../ItemTypeSwitch';

import { customField, systemField } from './testFields';

const LOGIN = {
  ItemType: ItemTypes.Login,
  HasTotp: true,
  HasPasskey: true,
  Fields: [
    systemField('login.url', ['https://example.com']),
    systemField('login.username', 'bob'),
    systemField('login.password', ''),
    systemField('notes.content', 'some notes'),
    customField('custom-1', 'PIN hint', 'secret', 1),
  ],
};

describe('getRemovedByTypeChange', () => {
  it('returns the filled-in fields, 2FA codes and passkeys the new type cannot hold', () => {
    expect(getRemovedByTypeChange(LOGIN, ItemTypes.Note)).toEqual(['fieldLabels.websiteUrl', 'fieldLabels.username', 'common.twoFactorAuthentication', 'common.passkeys']);
  });

  it('returns nothing when the type is unchanged or the item is new', () => {
    expect(getRemovedByTypeChange(LOGIN, ItemTypes.Login)).toEqual([]);
    expect(getRemovedByTypeChange(null, ItemTypes.Note)).toEqual([]);
  });

  it('keeps 2FA codes and passkeys for a type that holds them', () => {
    expect(getRemovedByTypeChange(LOGIN, ItemTypes.Alias)).toEqual([]);
  });

  it('only lists 2FA codes and passkeys the item has', () => {
    expect(getRemovedByTypeChange({ ...LOGIN, HasTotp: false, HasPasskey: false }, ItemTypes.Note)).toEqual(['fieldLabels.websiteUrl', 'fieldLabels.username']);
  });

  it('ignores multi-value fields with only empty values', () => {
    const item = { ItemType: ItemTypes.Login, Fields: [systemField('login.url', ['', ' '])] };
    expect(getRemovedByTypeChange(item, ItemTypes.CreditCard)).toEqual([]);
  });

  it('has an English label for every system field', () => {
    const missing = Object.keys(SystemFieldRegistry).filter(key => getTranslation(englishTranslations, getFieldLabelKey(key)) === undefined);
    expect(missing).toEqual([]);
  });
});
