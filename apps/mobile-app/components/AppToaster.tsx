import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useVerticalBarEdgeIOS } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { Toaster } from 'sonner-native';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';
import { RAIL_EDGE_MARGIN, useBottomBar } from '@/hooks/layout/useBottomBar';
import { setToastVisible } from '@/hooks/useToastVisible';

/** Height of the Material bottom navigation bar of the Android tabs. */
const ANDROID_TAB_BAR_HEIGHT = 80;

/** Gap between a toast and the bar or screen edge below it. */
const TOAST_GAP = 16;

/** Horizontal margin sonner-native gives each toast. */
const TOAST_MARGIN = 16;

/**
 * Bottom offset of the toasts: just above the tab bar, or near the bottom edge when there is none.
 */
function useToastBottomOffset(): number {
  const insets = useSafeAreaInsets();
  const bottomBar = useBottomBar();
  switch (bottomBar) {
    case 'side-rail':
      return RAIL_EDGE_MARGIN;
    case 'none':
      return insets.bottom + TOAST_GAP;
    case 'tab-bar':
      return Platform.OS === 'android' ? insets.bottom + ANDROID_TAB_BAR_HEIGHT + TOAST_GAP : insets.bottom + 60;
  }
}

/**
 * Horizontal bounds of the toasts.
 */
function useToastHorizontalBounds(): { left: number; right: number } {
  const insets = useSafeAreaInsets();
  const railEdge = useVerticalBarEdgeIOS();
  return {
    left: railEdge === 'leading' ? insets.left - TOAST_MARGIN : insets.left,
    right: railEdge === 'trailing' ? insets.right - TOAST_MARGIN : insets.right,
  };
}

/**
 * Holds the toasts while any show (sonner-native mounts it only then): in a window above the app on iOS, like sonner-native's default.
 */
function ToastOverlay({ children }: { children: React.ReactNode }): React.ReactNode {
  useEffect(() => {
    setToastVisible(true);
    return () => setToastVisible(false);
  }, []);
  return Platform.OS === 'ios' ? <FullWindowOverlay>{children}</FullWindowOverlay> : children;
}

/**
 * App-wide toast host (sonner-native).
 */
export function AppToaster(): React.ReactNode {
  const bounds = useToastHorizontalBounds();
  const colors = useColors();
  const colorScheme = useColorScheme();
  const offset = useToastBottomOffset();
  return (
    <Toaster
      ToasterOverlayWrapper={ToastOverlay}
      position="bottom-center"
      offset={offset}
      theme={colorScheme}
      duration={2500}
      positionerStyle={{ ...bounds, width: 'auto' }}
      toastOptions={{
        style: {
          backgroundColor: colors.modalSurfaceRaised,
          borderColor: colors.accentBorder,
          borderWidth: 1,
          elevation: 4,
          shadowColor: colors.black,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: colorScheme === 'dark' ? 0.3 : 0.08,
          shadowRadius: 6,
        },
        // Tinted success and error toasts stand out from the cards underneath.
        success: { backgroundColor: colors.toastSuccessBackground, borderColor: colors.toastSuccessBorder },
        error: { backgroundColor: colors.toastErrorBackground, borderColor: colors.toastErrorBorder },
        titleStyle: { color: colors.text },
        descriptionStyle: { color: colors.textMuted },
      }}
      icons={{
        success: <MaterialIcons name="check-circle-outline" size={20} color={colors.toastSuccessIcon} />,
        error: <MaterialIcons name="error-outline" size={20} color={colors.toastErrorIcon} />,
        info: <MaterialIcons name="info-outline" size={20} color={colors.primary} />,
        warning: <MaterialIcons name="warning-amber" size={20} color={colors.warning} />,
      }}
    />
  );
}
