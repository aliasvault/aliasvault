import { useFocusEffect } from 'expo-router';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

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

/*
 * Screens that hide the tab bar itself while they are shown, such as an Android task page: a Material full-screen dialog covers the
 * bottom navigation, and a tap on its tab would otherwise pop the page with the screens under it.
 */
const tabBarHiders = new Set<string>();

/**
 * Hide the tab bar while the calling screen is mounted and `hides` is true.
 */
export function useHidesTabBar(key: string, hides: boolean): void {
  useEffect(() => {
    if (!hides) {
      return;
    }
    tabBarHiders.add(key);
    listeners.forEach(listener => listener());
    return () => {
      tabBarHiders.delete(key);
      listeners.forEach(listener => listener());
    };
  }, [key, hides]);
}

/**
 * Whether a screen hides the tab bar (the `hidden` prop of the tabs).
 */
export function useIsTabBarHidden(): boolean {
  return useSyncExternalStore(subscribe, () => tabBarHiders.size > 0);
}

/**
 * What sits at the bottom edge under the focused screen; the tab bar until a screen reports.
 */
export function useBottomBar(): BottomBar {
  const railEdge = useVerticalBarEdgeIOS();
  const isTabBarVisible = useSyncExternalStore(subscribe, () => (focused?.isVisible ?? true) && tabBarHiders.size === 0);
  if (railEdge) {
    return 'side-rail';
  }
  return isTabBarVisible ? 'tab-bar' : 'none';
}
