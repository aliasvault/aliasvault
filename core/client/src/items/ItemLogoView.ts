import { FieldTypes, LogoKinds } from '@aliasvault/models/vault';

import type { Item, ItemField, ItemLogo, LogoSelection } from '@aliasvault/models/vault';

/**
 * The built-in logo key that shows the item type's own icon, so the item keeps it even when it has a URL.
 */
export const DEFAULT_BUILTIN_LOGO_KEY = 'default';

/**
 * Whether a choice leaves the icon following the item's URL. No choice at all means the same.
 * @param selection - the unsaved choice, if any.
 */
export function usesWebsiteLogo(selection: LogoSelection | undefined): boolean {
  return !selection || selection.Kind === LogoKinds.Favicon;
}

/**
 * The logo the item will show once saved (shown in edit UI).
 * @param storedLogo - the logo the item has in the vault.
 * @param pendingSelection - the unsaved choice, if any.
 * @param faviconSource - the domain the editor resolved from the URL field, when following the website.
 */
export function effectiveItemLogo(storedLogo: ItemLogo | undefined, pendingSelection: LogoSelection | undefined, faviconSource: string | null | undefined): ItemLogo | undefined {
  if (!pendingSelection) {
    return storedLogo;
  }
  if (pendingSelection.Kind === LogoKinds.Favicon) {
    return faviconSource ? { Id: '', Kind: LogoKinds.Favicon, Source: faviconSource } : undefined;
  }
  return { Id: '', Kind: pendingSelection.Kind, Source: pendingSelection.Source ?? '', Name: pendingSelection.Name };
}

/**
 * The item with the edit form's current values, so its icon preview follows the form (a card number shows the card's brand).
 * @param item - the item as loaded.
 * @param fieldValues - the form's values by field key.
 */
export function withFormFieldValues<T extends Pick<Item, 'Fields'>>(item: T, fieldValues: Record<string, string | string[]>): T {
  const untouched = item.Fields.filter(field => !(field.FieldKey in fieldValues));
  const edited = Object.entries(fieldValues).map(([FieldKey, Value]): ItemField => {
    const loaded = item.Fields.find(field => field.FieldKey === FieldKey);
    return loaded ? { ...loaded, Value } : { FieldKey, Value, Label: FieldKey, FieldType: FieldTypes.Text, IsHidden: false, DisplayOrder: 0, IsCustomField: false, EnableHistory: false };
  });
  return { ...item, Fields: [...untouched, ...edited] };
}

/**
 * The translation key describing where a logo comes from. The favicon key takes a `domain` parameter.
 * @param logo - the logo, or undefined when the item shows none.
 */
export function logoSourceTranslationKey(logo: ItemLogo | undefined): string {
  switch (logo?.Kind) {
    case LogoKinds.Builtin:
      return 'items.logo.sourceBuiltin';
    case LogoKinds.Custom:
      return 'items.logo.sourceCustom';
    case LogoKinds.Favicon:
      return 'items.logo.sourceFavicon';
    default:
      return 'items.logo.sourceNone';
  }
}
