import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RAIL_EDGE_MARGIN } from '@/hooks/layout/useBottomBar';

/**
 * Bottom offset for a floating view: `gap` above the tab bar, or level with the bottom of the iPhone Duo rail when the rail holds the tab bar.
 */
export function useFloatingBottomInset(gap: number): number {
  const insets = useSafeAreaInsets();
  const railEdge = useVerticalBarEdgeIOS();
  if (Platform.OS !== 'ios') {
    return gap;
  }
  return railEdge ? Math.max(RAIL_EDGE_MARGIN, gap) : insets.bottom + gap;
}
