import { useFocusEffect } from 'expo-router';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { useCallback, useSyncExternalStore } from 'react';

/** Distance of the iPhone Duo bar rail from the screen edge; it ignores the 34pt bottom safe area, so floating views line up with it. */
export const RAIL_EDGE_MARGIN = 24;

/**
 * What sits at the bottom edge under the focused screen: the tab bar, nothing (a modal, or a screen outside the tabs), or
 * nothing because the iPhone Duo bar rail holds the tab bar at the side.
 */
export type BottomBar = 'tab-bar' | 'side-rail' | 'none';

/*
 * Whether the tab bar shows under the focused screen. Every stack screen reports it while it has focus (see StackScreen):
 * a modal or sheet covers the tab bar, and screens outside the tabs have none.
 */
let focused: { routeKey: string; isVisible: boolean } | null = null;
const listeners = new Set<() => void>();

/**
 * Subscribe to changes.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Record what the focused screen reported.
 */
function setFocused(next: typeof focused): void {
  focused = next;
  listeners.forEach(listener => listener());
}

/**
 * Whether the tab bar shows under a screen of a tab's stack: a modal or sheet covers it.
 */
export function isTabBarVisibleUnder(options: { presentation?: string }): boolean {
  return !options.presentation || options.presentation === 'card';
}

/**
 * Report, while the screen has focus, whether the tab bar shows under it.
 */
export function useReportTabBarVisible(routeKey: string, isVisible: boolean): void {
  useFocusEffect(useCallback(() => {
    setFocused({ routeKey, isVisible });
    return () => {
      if (focused?.routeKey === routeKey) {
        setFocused(null);
      }
    };
  }, [routeKey, isVisible]));
}

/**
 * What sits at the bottom edge under the focused screen; the tab bar until a screen reports.
 */
export function useBottomBar(): BottomBar {
  const railEdge = useVerticalBarEdgeIOS();
  const isTabBarVisible = useSyncExternalStore(subscribe, () => focused?.isVisible ?? true);
  if (railEdge) {
    return 'side-rail';
  }
  return isTabBarVisible ? 'tab-bar' : 'none';
}
