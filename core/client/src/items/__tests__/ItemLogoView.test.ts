import { FieldTypes, getFieldValue, LogoKinds } from '@aliasvault/models/vault';
import { describe, expect, it } from 'vitest';

import { effectiveItemLogo, logoSourceTranslationKey, usesWebsiteLogo, withFormFieldValues } from '../ItemLogoView';
import { getItemTypeIcon } from '../ItemTypeRegistry';

import type { ItemLogo } from '@aliasvault/models/vault';

const stored: ItemLogo = { Id: 'logo-1', Kind: LogoKinds.Builtin, Source: 'bank' };

describe('usesWebsiteLogo', () => {
  it('follows the website without a choice or with a favicon choice', () => {
    expect(usesWebsiteLogo(undefined)).toBe(true);
    expect(usesWebsiteLogo({ Kind: LogoKinds.Favicon })).toBe(true);
    expect(usesWebsiteLogo({ Kind: LogoKinds.Builtin, Source: 'mail' })).toBe(false);
  });
});

describe('effectiveItemLogo', () => {
  it('keeps the stored logo while nothing was chosen', () => {
    expect(effectiveItemLogo(stored, undefined, 'example.com')).toBe(stored);
  });

  it('previews a built-in choice over the stored logo', () => {
    expect(effectiveItemLogo(stored, { Kind: LogoKinds.Builtin, Source: 'mail' }, null)).toEqual({ Id: '', Kind: LogoKinds.Builtin, Source: 'mail', Name: undefined });
  });

  it('previews the resolved domain when going back to the website icon', () => {
    expect(effectiveItemLogo(stored, { Kind: LogoKinds.Favicon }, 'example.com')).toEqual({ Id: '', Kind: LogoKinds.Favicon, Source: 'example.com' });
    expect(effectiveItemLogo(stored, { Kind: LogoKinds.Favicon }, null)).toBeUndefined();
  });
});

describe('withFormFieldValues', () => {
  const card = { ItemType: 'CreditCard' as const, Fields: [{ FieldKey: 'card.number', Label: 'card.number', FieldType: FieldTypes.Text, Value: '4111111111111111', IsHidden: true, DisplayOrder: 0, IsCustomField: false, EnableHistory: false }] };

  it('shows the brand of the card number as typed', () => {
    expect(getItemTypeIcon(card)).toBe('visa');
    expect(getItemTypeIcon(withFormFieldValues(card, { 'card.number': '5555 5555 5555 4444' }))).toBe('mastercard');
    expect(getItemTypeIcon(withFormFieldValues({ ...card, Fields: [] }, { 'card.number': '3782 822463 10005' }))).toBe('amex');
  });

  it('keeps the loaded fields the form has no value for', () => {
    const preview = withFormFieldValues(card, { 'card.cardholder_name': 'Jane Doe' });
    expect(getFieldValue(preview, 'card.number')).toBe('4111111111111111');
    expect(getFieldValue(preview, 'card.cardholder_name')).toBe('Jane Doe');
  });
});

describe('logoSourceTranslationKey', () => {
  it('names each kind and the absence of a logo', () => {
    expect(logoSourceTranslationKey(undefined)).toBe('items.logo.sourceNone');
    expect(logoSourceTranslationKey(stored)).toBe('items.logo.sourceBuiltin');
    expect(logoSourceTranslationKey({ Id: '', Kind: LogoKinds.Custom, Source: 'abc' })).toBe('items.logo.sourceCustom');
    expect(logoSourceTranslationKey({ Id: '', Kind: LogoKinds.Favicon, Source: 'example.com' })).toBe('items.logo.sourceFavicon');
  });
});
