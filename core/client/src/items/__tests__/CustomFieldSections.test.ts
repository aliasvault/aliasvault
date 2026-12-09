import { groupCustomFieldsBySection } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { wrapCustomFieldsInSection } from '../CustomFieldSections';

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
