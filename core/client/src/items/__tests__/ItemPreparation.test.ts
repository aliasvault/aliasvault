import { groupCustomFieldsBySection } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { prepareItemForDisplay } from '../ItemPreparation';

import { customField, systemField } from './testFields';

/**
 * A translate function with the Dutch text of the keys the preparation uses.
 */
const t = (key: string): string => (key === 'common.customFields' ? 'Aangepaste velden' : key);

describe('prepareItemForDisplay', () => {
  it('shows the custom fields of an item from before sections under a translated first section', () => {
    const item = { Fields: [systemField('login.username', 'jane'), customField('a', 'PIN', '1234', 0)] };

    expect(groupCustomFieldsBySection(prepareItemForDisplay(item, t)).map(g => g.Section?.Label)).toEqual(['Aangepaste velden']);
  });
});
