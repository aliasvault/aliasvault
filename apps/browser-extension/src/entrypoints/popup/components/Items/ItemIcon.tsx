import SqliteClient from '@aliasvault/client/database/SqliteClient';
import { canShowFavicon, getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { getBuiltinLogoSvg, ItemTypeIconSvgs } from '@aliasvault/models/icons';
import { LogoKinds, type Item } from '@aliasvault/models/vault';
import React from 'react';

/**
 * Corner rounding for raster logos, proportional to the icon size so every size looks the same.
 */
const LOGO_ROUNDING = 'rounded-[17%]';

type ItemIconProps = {
  item: Item;
  className?: string;
};

/**
 * Renders an SVG string as a React component using dangerouslySetInnerHTML.
 * The SVG is wrapped in a div to apply className for sizing.
 */
const SvgIcon: React.FC<{ svg: string; className?: string }> = ({ svg, className = 'w-8 h-8' }) => (
  <div
    data-item-icon=""
    className={`${className} flex-shrink-0`}
    dangerouslySetInnerHTML={{ __html: svg }}
  />
);

/**
 * The icon of an item: a logo the user picked, its website's favicon, or its type icon.
 */
const ItemIcon: React.FC<ItemIconProps> = ({ item, className = 'w-8 h-8' }) => {
  /*
   * An icon the user picked themselves outranks the item type's own icon: they asked for this
   * drawing on this item. Automatic favicons do not, so a card keeps showing a card.
   */
  const chosen = item.LogoInfo && item.LogoInfo.Kind !== LogoKinds.Favicon ? item.LogoInfo : null;
  if (chosen?.Kind === LogoKinds.Builtin) {
    const builtinSvg = getBuiltinLogoSvg(chosen.Source);
    if (builtinSvg) {
      return <SvgIcon svg={builtinSvg} className={className} />;
    }
  }
  if (chosen?.Kind === LogoKinds.Custom) {
    const uploadedSrc = item.Logo ? SqliteClient.imgSrcFromBytes(item.Logo) : null;
    if (uploadedSrc) {
      return <img data-item-icon="" src={uploadedSrc} alt={item.Name ?? 'Item'} className={`${className} flex-shrink-0 ${LOGO_ROUNDING}`} />;
    }
  }

  const fallbackSvg = ItemTypeIconSvgs[getItemTypeIcon(item)];
  const logoSrc = canShowFavicon(item) && item.Logo ? SqliteClient.imgSrcFromBytes(item.Logo) : null;

  if (logoSrc) {
    return (
      <img
        data-item-icon=""
        src={logoSrc}
        alt={item.Name || 'Item'}
        className={`${className} flex-shrink-0 ${LOGO_ROUNDING}`}
        onError={(e) => {
          // On error, replace with the type's icon
          const target = e.target as HTMLImageElement;
          target.style.display = 'none';
          const parent = target.parentElement;
          if (parent) {
            const placeholder = document.createElement('div');
            placeholder.dataset.itemIcon = '';
            placeholder.className = className;
            placeholder.innerHTML = fallbackSvg;
            parent.insertBefore(placeholder, target);
          }
        }}
      />
    );
  }

  return <SvgIcon svg={fallbackSvg} className={className} />;
};

export default ItemIcon;
