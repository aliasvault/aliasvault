import type { ItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';

/**
 * The image of a type's icon in the iOS asset catalog, for native iOS menus, which cannot draw an SVG.
 */
export const itemTypeIosImage = (info: ItemTypeInfo): { uri: string } => ({ uri: `ui-${info.icon}` });
