import SqliteClient from '@aliasvault/client/database/SqliteClient';
import { canShowFavicon, getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { getBuiltinLogoSvg, ItemTypeIconSvgs } from '@aliasvault/models/icons';
import { LogoKinds, type Item } from '@aliasvault/models/vault';
import React, { useState } from 'react';

type ItemIconProps = {
  item: Item;
  altText?: string;
  /** Tailwind size classes. */
  sizeClass?: string;
};

/**
 * Render an SVG string inside a sized wrapper.
 */
const SvgIcon: React.FC<{ svg: string; sizeClass: string }> = ({ svg, sizeClass }) => (
  <span data-item-icon="" className={`${sizeClass} flex-shrink-0 inline-block [&>svg]:w-full [&>svg]:h-full`} dangerouslySetInnerHTML={{ __html: svg }} />
);

/**
 * The icon of an item, either a logo the user picked, fetched favicon or default (fallback) icon.
 */
const ItemIcon: React.FC<ItemIconProps> = ({ item, altText, sizeClass = 'w-10 h-10' }) => {
  const [imageFailed, setImageFailed] = useState(false);

  const chosen = item.LogoInfo && item.LogoInfo.Kind !== LogoKinds.Favicon ? item.LogoInfo : null;
  if (chosen?.Kind === LogoKinds.Builtin) {
    // A key without a drawing (such as DEFAULT_BUILTIN_LOGO_KEY) shows the type icon, never a favicon.
    return <SvgIcon svg={getBuiltinLogoSvg(chosen.Source) ?? ItemTypeIconSvgs[getItemTypeIcon(item)]} sizeClass={sizeClass} />;
  }
  if (chosen?.Kind === LogoKinds.Custom) {
    const uploadedSrc = item.Logo ? SqliteClient.imgSrcFromBytes(item.Logo) : null;
    if (uploadedSrc && !imageFailed) {
      return <img data-item-icon="" src={uploadedSrc} alt={altText ?? item.Name ?? 'Item'} className={`${sizeClass} flex-shrink-0 rounded-[17%]`} loading="lazy" decoding="async" onError={() => setImageFailed(true)} />;
    }
  }

  const logoSrc = canShowFavicon(item) && item.Logo && !imageFailed ? SqliteClient.imgSrcFromBytes(item.Logo) : null;
  if (logoSrc) {
    return <img data-item-icon="" src={logoSrc} alt={altText ?? item.Name ?? 'Item'} className={`${sizeClass} flex-shrink-0 rounded-[17%]`} loading="lazy" decoding="async" onError={() => setImageFailed(true)} />;
  }

  return <SvgIcon svg={ItemTypeIconSvgs[getItemTypeIcon(item)]} sizeClass={sizeClass} />;
};

export default ItemIcon;
