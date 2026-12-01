import { FieldKey, FieldTypes } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { applySearchFilter, matchesSearchWord } from '../ItemFilters';

import type { Item, ItemField } from '@aliasvault/models/vault';

type SearchItem = Pick<Item, 'Name' | 'Fields'>;

/**
 * Build a test field.
 */
const field = (Value: string, FieldType: string = FieldTypes.Text): ItemField => ({ Value, FieldType, IsHidden: false, Label: '' } as ItemField);

/**
 * Build a test item.
 */
const item = (Name: string, ...Fields: ItemField[]): SearchItem => ({ Name, Fields });

describe('matchesSearchWord', () => {
  it('matches at the start of a word', () => {
    expect(matchesSearchWord('my bank', 'bank')).toBe(true);
    expect(matchesSearchWord('bank account', 'bank')).toBe(true);
    expect(matchesSearchWord('databank', 'bank')).toBe(false);
  });

  it('treats any non-letter, non-digit character as a word boundary', () => {
    expect(matchesSearchWord('https://github.com/login', 'github.com')).toBe(true);
    expect(matchesSearchWord('https://mysubdomain.example.com', 'mysubdomain.ex')).toBe(true);
    expect(matchesSearchWord('john@gmail.com', 'gmail')).toBe(true);
    expect(matchesSearchWord('my-bank', 'bank')).toBe(true);
    expect(matchesSearchWord('foo/bank', 'bank')).toBe(true);
    expect(matchesSearchWord('first_last', 'last')).toBe(true);
  });

  it('does not match inside a word', () => {
    expect(matchesSearchWord('https://notexample.com', 'example.com')).toBe(false);
    expect(matchesSearchWord('john@gmail.com', 'mail')).toBe(false);
    expect(matchesSearchWord('paypal', 'pal')).toBe(false);
    expect(matchesSearchWord('café', 'fé')).toBe(false);
  });

  it('checks every occurrence, not only the first', () => {
    expect(matchesSearchWord('databank bank', 'bank')).toBe(true);
  });

  it('matches anywhere when the word starts with punctuation', () => {
    expect(matchesSearchWord('https://example.com', '.com')).toBe(true);
    expect(matchesSearchWord('john@gmail.com', '@gmail')).toBe(true);
  });

  it('matches anywhere in scripts written without spaces', () => {
    expect(matchesSearchWord('中国银行', '银行')).toBe(true);
    expect(matchesSearchWord('アマゾンジャパン', 'ジャパン')).toBe(true);
  });

  it('treats an astral letter before the match as part of the word', () => {
    expect(matchesSearchWord('𝒜bank', 'bank')).toBe(false);
    expect(matchesSearchWord('😀bank', 'bank')).toBe(true);
  });

  it('treats * as any characters', () => {
    expect(matchesSearchWord('databank', '*bank')).toBe(true);
    expect(matchesSearchWord('databank', '*ban*')).toBe(true);
    expect(matchesSearchWord('my bank', 'b*k')).toBe(true);
    expect(matchesSearchWord('databank', 'b*k')).toBe(false);
    expect(matchesSearchWord('bank account', 'bank*count')).toBe(true);
    expect(matchesSearchWord('bank account', 'count*bank')).toBe(false);
    expect(matchesSearchWord('bank', 'bank*')).toBe(true);
    expect(matchesSearchWord('anything', '*')).toBe(true);
  });
});

describe('applySearchFilter', () => {
  const items = [
    item('Databank', field('player@databank.net')),
    item('My Bank', field('https://www.mybank.com'), field('bank-user')),
    item('Shop', field('bank', FieldTypes.Password)),
  ];

  it('returns all items for an empty term', () => {
    expect(applySearchFilter(items, '   ')).toHaveLength(3);
  });

  it('keeps only word-start matches and skips secret values', () => {
    expect(applySearchFilter(items, 'bank').map(i => i.Name)).toEqual(['My Bank']);
  });

  it('requires every query word to match', () => {
    expect(applySearchFilter(items, 'my bank').map(i => i.Name)).toEqual(['My Bank']);
    expect(applySearchFilter(items, 'my databank')).toHaveLength(0);
  });

  it('lifts the word-start rule with a leading *', () => {
    expect(applySearchFilter(items, '*bank').map(i => i.Name)).toEqual(['Databank', 'My Bank']);
  });

  it('is case-insensitive', () => {
    expect(applySearchFilter(items, 'DATA').map(i => i.Name)).toEqual(['Databank']);
  });

  it('does not match system field labels', () => {
    const login = item('Shop', { ...field('shopper', FieldTypes.Text), FieldKey: FieldKey.LoginEmail, Label: FieldKey.LoginEmail });
    expect(applySearchFilter([login], 'email')).toHaveLength(0);
    expect(applySearchFilter([login], 'login')).toHaveLength(0);
  });

  it('matches custom field labels', () => {
    const custom = item('Shop', { ...field('42'), FieldKey: 'f3b1', Label: 'Customer number', IsCustomField: true });
    expect(applySearchFilter([custom], 'customer')).toHaveLength(1);
  });
});

describe('applySearchFilter ranking', () => {
  /**
   * Build a login email field.
   */
  const email =(value: string): ItemField => ({ ...field(value, FieldTypes.Email), FieldKey: FieldKey.LoginEmail });
  /**
   * Build a login URL field.
   */
  const url = (value: string): ItemField => ({ ...field(value, FieldTypes.URL), FieldKey: FieldKey.LoginUrl });

  it('puts the item named after the term above items that only use it in their email', () => {
    const others = Array.from({ length: 50 }, (_, i) => item(`Shop ${i}`, email('me@gmail.com')));
    const results = applySearchFilter([...others, item('Gmail', email('me@gmail.com'))], 'gmail');
    expect(results).toHaveLength(51);
    expect(results[0].Name).toBe('Gmail');
  });

  it('ranks an exact name, then a name prefix, a name word, a URL, an email and other fields', () => {
    const results = applySearchFilter([
      item('Notes', field('bank details')),
      item('Shop', email('bank@example.com')),
      item('Portal', url('https://bank.example.com')),
      item('My Bank'),
      item('Bank Account'),
      item('Bank'),
    ], 'bank');
    expect(results.map(i => i.Name)).toEqual(['Bank', 'Bank Account', 'My Bank', 'Portal', 'Shop', 'Notes']);
  });

  it('counts every word, so more words in the name rank higher', () => {
    const results = applySearchFilter([
      item('Bank', email('work@example.com')),
      item('Bank Work'),
    ], 'bank work');
    expect(results.map(i => i.Name)).toEqual(['Bank Work', 'Bank']);
  });

  it('keeps the input order for equal matches', () => {
    const results = applySearchFilter([item('Shop C', email('a@gmail.com')), item('Shop A', email('b@gmail.com')), item('Shop B', email('c@gmail.com'))], 'gmail');
    expect(results.map(i => i.Name)).toEqual(['Shop C', 'Shop A', 'Shop B']);
  });
});
