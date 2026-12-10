import { ItemTypes } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { ITEM_TYPES, ITEM_TYPE_MERGE_GROUPS, PRIMARY_ITEM_TYPES, canShowFavicon, getItemSubtitle, getItemTypeIcon } from '../ItemTypeRegistry';

import { systemField } from './testFields';

import type { Item, ItemType } from '@aliasvault/models/vault';

/**
 * An item of a type with the given system field values.
 * @param itemType - The item type
 * @param values - System field values by key
 * @returns The item
 */
function item(itemType: string, values: Record<string, string> = {}): Pick<Item, 'ItemType' | 'Fields'> {
  return { ItemType: itemType as ItemType, Fields: Object.entries(values).map(([fieldKey, value]) => systemField(fieldKey, value)) };
}

describe('ITEM_TYPES', () => {
  it('has an entry for every item type', () => {
    expect(ITEM_TYPES.map(info => info.type).sort()).toEqual(Object.values(ItemTypes).sort());
  });

  it('lists the primary types first', () => {
    expect(ITEM_TYPES.slice(0, PRIMARY_ITEM_TYPES.length).every(info => info.primary)).toBe(true);
    expect(ITEM_TYPES.map(info => info.type)).toEqual([ItemTypes.Login, ItemTypes.Alias, ItemTypes.Note, ItemTypes.CreditCard, ItemTypes.Identity, ItemTypes.Wifi]);
  });
});

describe('ITEM_TYPE_MERGE_GROUPS', () => {
  it('puts every item type in a merge group', () => {
    expect([...new Set(ITEM_TYPE_MERGE_GROUPS.flat())].sort()).toEqual(Object.values(ItemTypes).sort());
  });

  it('never orders two types the other way round in another group', () => {
    const pairs = ITEM_TYPE_MERGE_GROUPS.flatMap(group => group.flatMap((lower, index) => group.slice(index + 1).map(higher => [lower, higher])));
    for (const [lower, higher] of pairs) {
      expect(pairs, `${lower} and ${higher} are ordered both ways`).not.toContainEqual([higher, lower]);
    }
  });
});

describe('getItemSubtitle', () => {
  it('shows the username of a login, or the email when there is no username', () => {
    expect(getItemSubtitle(item(ItemTypes.Login, { 'login.username': 'bob', 'login.email': 'bob@example.com' }))).toBe('bob');
    expect(getItemSubtitle(item(ItemTypes.Alias, { 'login.username': ' ', 'login.email': 'bob@example.com' }))).toBe('bob@example.com');
  });

  it('shows the full name of an identity and the last four digits of a card', () => {
    expect(getItemSubtitle(item(ItemTypes.Identity, { 'identity.first_name': 'Jane', 'identity.last_name': 'Doe' }))).toBe('Jane Doe');
    expect(getItemSubtitle(item(ItemTypes.CreditCard, { 'card.number': '4111 1111 1111 1234' }))).toBe('•••• 1234');
    expect(getItemSubtitle(item(ItemTypes.CreditCard, { 'card.number': '123' }))).toBe('');
    expect(getItemSubtitle(item(ItemTypes.Wifi, { 'wifi.ssid': 'Home' }))).toBe('Home');
  });

  it('shows nothing for a note or a type this build does not know', () => {
    expect(getItemSubtitle(item(ItemTypes.Note, { 'login.username': 'bob' }))).toBe('');
    expect(getItemSubtitle(item('FutureType', { 'login.username': 'bob' }))).toBe('');
  });
});

describe('getItemTypeIcon', () => {
  it('shows the card brand from the number', () => {
    expect(getItemTypeIcon(item(ItemTypes.CreditCard, { 'card.number': '4111111111111111' }))).toBe('visa');
    expect(getItemTypeIcon(item(ItemTypes.CreditCard, { 'card.number': '5500 0000 0000 0004' }))).toBe('mastercard');
    expect(getItemTypeIcon(item(ItemTypes.CreditCard, { 'card.number': '378282246310005' }))).toBe('amex');
    expect(getItemTypeIcon(item(ItemTypes.CreditCard, { 'card.number': '6011111111111117' }))).toBe('discover');
    expect(getItemTypeIcon(item(ItemTypes.CreditCard, { 'card.number': '9999' }))).toBe('credit-card');
    expect(getItemTypeIcon(item(ItemTypes.CreditCard))).toBe('credit-card');
  });

  it('shows the type icon of the other types and the placeholder for an unknown type', () => {
    expect(getItemTypeIcon(item(ItemTypes.Login))).toBe('placeholder');
    expect(getItemTypeIcon(item(ItemTypes.Alias))).toBe('alias');
    expect(getItemTypeIcon(item(ItemTypes.Note))).toBe('note');
    expect(getItemTypeIcon(item(ItemTypes.Identity))).toBe('identity');
    expect(getItemTypeIcon(item(ItemTypes.Wifi))).toBe('wifi');
    expect(getItemTypeIcon(item('FutureType'))).toBe('placeholder');
  });
});

describe('canShowFavicon', () => {
  it('lets only types with a website URL, and unknown types, show a favicon', () => {
    expect(canShowFavicon(item(ItemTypes.Login))).toBe(true);
    expect(canShowFavicon(item(ItemTypes.Alias))).toBe(true);
    expect(canShowFavicon(item('FutureType'))).toBe(true);
    expect(canShowFavicon(item(ItemTypes.CreditCard))).toBe(false);
    expect(canShowFavicon(item(ItemTypes.Note))).toBe(false);
    expect(canShowFavicon(item(ItemTypes.Identity))).toBe(false);
  });
});
