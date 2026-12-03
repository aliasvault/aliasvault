import { ITEM_TYPES, type ItemTypeInfo } from '@aliasvault/client/items/ItemTypeRegistry';
import { ItemTypeColors } from '@aliasvault/models/colors';
import { ItemTypes, type ItemType } from '@aliasvault/models/vault';

/**
 * Item type option: the shared type info (with its icon) plus its color.
 */
export type ItemTypeOption = ItemTypeInfo & {
  /** The type's color, for its icon tile in the list of item types to create. */
  color: string;
};

/**
 * The color of each item type.
 */
const ITEM_TYPE_COLORS: Record<ItemType, string> = {
  [ItemTypes.Login]: ItemTypeColors.login,
  [ItemTypes.Alias]: ItemTypeColors.alias,
  [ItemTypes.CreditCard]: ItemTypeColors.creditCard,
  [ItemTypes.Note]: ItemTypeColors.note,
  [ItemTypes.Identity]: ItemTypeColors.identity,
};

/**
 * All item types with their colors, in the order of the list of all types.
 */
export const ITEM_TYPE_OPTIONS: ItemTypeOption[] = ITEM_TYPES.map(info => ({ ...info, color: ITEM_TYPE_COLORS[info.type] }));

/**
 * The item types the "+" menu lists directly.
 */
export const PRIMARY_ITEM_TYPE_OPTIONS: ItemTypeOption[] = ITEM_TYPE_OPTIONS.filter(option => option.primary);

/**
 * The other item types, listed under "More" in the list of all types.
 */
export const SECONDARY_ITEM_TYPE_OPTIONS: ItemTypeOption[] = ITEM_TYPE_OPTIONS.filter(option => !option.primary);

/**
 * The image of a type's icon in the iOS asset catalog, for native iOS menus, which cannot draw an SVG.
 */
export const itemTypeIosImage = (option: ItemTypeOption): { uri: string } => ({ uri: `ui-${option.icon}` });
