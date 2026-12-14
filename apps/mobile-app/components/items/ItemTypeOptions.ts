import type { ItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';

/**
 * The image of a type's icon in the iOS asset catalog, for native iOS menus, which cannot draw an SVG.
 */
export const itemTypeIosImage = (info: ItemTypeInfo): { uri: string } => ({ uri: `ui-${info.icon}` });

/**
 * The Android drawable of a type's icon, for native Android menus.
 */
export const itemTypeAndroidDrawable = (info: ItemTypeInfo): string => `ic_ui_${info.icon.replace(/-/g, '_')}`;
