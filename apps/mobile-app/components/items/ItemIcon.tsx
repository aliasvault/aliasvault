import { useEffect, useState } from 'react';
import { Image, ImageStyle, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { canShowFavicon, getItemTypeIcon } from '@aliasvault/client/items/ItemTypeRegistry';
import { LogoKinds } from '@aliasvault/models/vault';

import type { DisplayItem } from '@/utils/DisplayItem';

import { useColorScheme } from '@/hooks/useColorScheme';
import { normalizeSvgLogo } from '@/platform/NativeRustCore';

// Import centralized icon components (auto-generated from core/models/src/icons)
import { builtinLogoComponents, type BuiltinLogoComponentKey } from './BuiltinLogoComponents';
import { itemTypeIconComponents, PlaceholderIcon } from './ItemTypeIconComponents';

/**
 * The start of an SVG logo's data URI.
 */
const SVG_DATA_URI_PREFIX = 'data:image/svg+xml;base64,';

/**
 * Corner radius of a logo.
 */
const LOGO_RADIUS_RATIO = 0.17;

/**
 * Most normalized SVG logos kept in memory.
 */
const MAX_CACHED_SVG_LOGOS = 500;

/**
 * Normalized SVG logos by color scheme and base64 source, null for a logo that cannot be drawn.
 */
const normalizedSvgLogos = new Map<string, string | null>();

/**
 * Normalizations in flight, so items sharing a logo make one native call.
 */
const pendingSvgLogos = new Map<string, Promise<string | null>>();

/**
 * The SVG logo as simplified markup react-native-svg draws like a browser: undefined while normalizing, null when it cannot be drawn.
 */
function useNormalizedSvgLogo(svgBase64: string | null, dark: boolean): string | null | undefined {
  const key = svgBase64 === null ? null : `${dark ? 'dark' : 'light'}:${svgBase64}`;
  const [, setResolvedKey] = useState<string | null>(null);

  useEffect(() => {
    if (key === null || svgBase64 === null || normalizedSvgLogos.has(key)) {
      return;
    }
    let active = true;
    let request = pendingSvgLogos.get(key);
    if (!request) {
      request = normalizeSvgLogo(svgBase64, dark).catch(() => null);
      pendingSvgLogos.set(key, request);
    }
    void request.then((svg) => {
      pendingSvgLogos.delete(key);
      if (normalizedSvgLogos.size >= MAX_CACHED_SVG_LOGOS) {
        normalizedSvgLogos.delete(normalizedSvgLogos.keys().next().value as string);
      }
      normalizedSvgLogos.set(key, svg);
      if (active) {
        setResolvedKey(key);
      }
    });
    return (): void => {
      active = false;
    };
  }, [key, svgBase64, dark]);

  if (key === null) {
    return null;
  }
  return normalizedSvgLogos.has(key) ? normalizedSvgLogos.get(key) ?? null : undefined;
}

/**
 * Item icon props.
 */
type ItemIconProps = {
  item: DisplayItem;
  style?: ImageStyle;
};

/**
 * The component for a built-in icon key, or null when the key is unknown to this client (a newer version may have added it).
 */
export const getBuiltinLogoComponent = (key: string): typeof builtinLogoComponents[BuiltinLogoComponentKey] | null => {
  return Object.prototype.hasOwnProperty.call(builtinLogoComponents, key) ? builtinLogoComponents[key as BuiltinLogoComponentKey] : null;
};

/**
 * Item icon component, either a logo the user picked, fetched favicon or default (fallback) icon.
 */
export function ItemIcon({ item, style }: ItemIconProps) : React.ReactNode {
  const width = Number(style?.width ?? styles.logo.width);
  const height = Number(style?.height ?? styles.logo.height);
  const FallbackIcon = itemTypeIconComponents[getItemTypeIcon(item)];

  // A built-in icon carries no bytes: every platform draws it from the shared catalog.
  if (item.LogoInfo?.Kind === LogoKinds.Builtin) {
    // A key without a drawing (such as DEFAULT_BUILTIN_LOGO_KEY) shows the type icon, never a favicon.
    const BuiltinIcon = getBuiltinLogoComponent(item.LogoInfo.Source) ?? FallbackIcon;
    return (
      <View style={[styles.iconContainer, style]}>
        <BuiltinIcon width={width} height={height} />
      </View>
    );
  }

  // An uploaded image is shown like any other logo; a custom row without bytes falls through to the type's icon.
  if (item.LogoInfo?.Kind === LogoKinds.Custom && item.LogoDataUri) {
    return <LogoImage dataUri={item.LogoDataUri} style={style} FallbackIcon={FallbackIcon} />;
  }

  // Items with a website show its favicon when they have one; the others show their type icon.
  if (canShowFavicon(item) && item.LogoDataUri) {
    return <LogoImage dataUri={item.LogoDataUri} style={style} FallbackIcon={FallbackIcon} />;
  }

  return (
    <View style={[styles.iconContainer, style]}>
      <FallbackIcon width={width} height={height} />
    </View>
  );
}

/**
 * Render a logo from its data URI, or `FallbackIcon` when the SVG cannot be drawn.
 */
function LogoImage({ dataUri, style, FallbackIcon }: { dataUri: string; style?: ImageStyle; FallbackIcon: typeof PlaceholderIcon }): React.ReactNode {
  const svgWidth = Number(style?.width ?? styles.logo.width);
  const svgHeight = Number(style?.height ?? styles.logo.height);
  const isSvg = dataUri.startsWith(SVG_DATA_URI_PREFIX);
  const borderRadius = Math.round(svgWidth * LOGO_RADIUS_RATIO);

  const svg = useNormalizedSvgLogo(isSvg ? dataUri.slice(SVG_DATA_URI_PREFIX.length) : null, useColorScheme() === 'dark');

  if (!isSvg) {
    return <Image source={{ uri: dataUri }} style={[styles.logo, style, { borderRadius }]} />;
  }

  const placeholder = (
    <View style={[styles.iconContainer, style]}>
      <FallbackIcon width={svgWidth} height={svgHeight} />
    </View>
  );

  // An SVG that cannot be drawn shows the type's icon; while it is normalized the space stays empty.
  if (svg === null) {
    return placeholder;
  }

  // react-native-svg does not clip to a border radius, so a wrapping view does the rounding.
  return (
    <View
      style={{
        borderRadius,
        overflow: 'hidden',
        width: svgWidth,
        height: svgHeight,
        marginLeft: Number(style?.marginLeft ?? 0),
        marginRight: Number(style?.marginRight ?? 0),
        marginTop: Number(style?.marginTop ?? 0),
        marginBottom: Number(style?.marginBottom ?? 0),
      }}
    >
      {svg !== undefined && <SvgXml xml={svg} width={svgWidth} height={svgHeight} fallback={placeholder} />}
    </View>
  );
}

const styles = StyleSheet.create({
  logo: {
    height: 32,
    width: 32,
  },
  iconContainer: {
    borderRadius: 4,
    overflow: 'hidden',
  },
});
