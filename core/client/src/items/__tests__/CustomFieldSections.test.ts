import { groupCustomFieldsBySection } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { insertSectionCopy, nextSectionName, wrapCustomFieldsInSection } from '../CustomFieldSections';

import { customField, section, systemField } from './testFields';

const NAME = 'Custom Fields';

describe('wrapCustomFieldsInSection', () => {
  it('puts the custom fields of an item from before sections under a first section', () => {
    const item = { Fields: [systemField('login.username', 'jane'), customField('a', 'PIN', '1234', 0), customField('b', 'Code', '42', 0)] };

    const groups = groupCustomFieldsBySection(wrapCustomFieldsInSection(item, NAME));

    expect(groups).toHaveLength(1);
    expect(groups[0].Section?.Label).toBe(NAME);
    expect(groups[0].Fields.map(f => f.FieldKey)).toEqual(['a', 'b']);
  });

  it('only wraps the fields above the first section', () => {
    const item = { Fields: [customField('a', 'PIN', '1234', 3), section('s', 'Bank', 4), customField('b', 'IBAN', 'NL00', 5)] };

    const groups = groupCustomFieldsBySection(wrapCustomFieldsInSection(item, NAME));

    expect(groups.map(g => [g.Section?.Label, g.Fields.map(f => f.FieldKey)])).toEqual([[NAME, ['a']], ['Bank', ['b']]]);
  });

  it('leaves an item that starts with a section or has no custom fields as it is', () => {
    const sectioned = { Fields: [section('s', 'Bank', 0), customField('a', 'IBAN', 'NL00', 1)] };
    const plain = { Fields: [systemField('login.username', 'jane')] };

    expect(wrapCustomFieldsInSection(sectioned, NAME)).toBe(sectioned);
    expect(wrapCustomFieldsInSection(plain, NAME)).toBe(plain);
  });
});

describe('insertSectionCopy', () => {
  const isSection = (field: string): boolean => field.startsWith('#');

  it('inserts a copy of the section and its fields right after its last field', () => {
    const fields = ['#bank', 'iban', 'swift', '#passport', 'number'];

    expect(insertSectionCopy(fields, 0, field => `${field}*`, isSection)).toEqual(['#bank', 'iban', 'swift', '#bank*', 'iban*', 'swift*', '#passport', 'number']);
    expect(insertSectionCopy(fields, 3, field => `${field}*`, isSection)).toEqual([...fields, '#passport*', 'number*']);
  });

  it('copies an empty section on its own', () => {
    expect(insertSectionCopy(['#a', '#b', 'x'], 0, field => `${field}*`, isSection)).toEqual(['#a', '#a*', '#b', 'x']);
  });
});

describe('nextSectionName', () => {
  it('numbers a taken name, and numbers a numbered name from its base instead of stacking suffixes', () => {
    expect(nextSectionName('Bank', ['Passport'])).toBe('Bank');
    expect(nextSectionName('Bank', ['Bank'])).toBe('Bank (1)');
    expect(nextSectionName('Bank (1)', ['Bank', 'Bank (1)'])).toBe('Bank (2)');
  });
});
