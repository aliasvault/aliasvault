import { Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/useColorScheme';
import { useFloatingBottomInset } from '@/hooks/layout/useFloatingBottomInset';

type DropdownMenuProps = {
  onClose: () => void;
  /** Distance from the top of the screen container; defaults to just below the header. */
  top?: number;
  /** `end` keeps a narrow menu at the right edge, `full` spans the screen width. */
  align?: 'end' | 'full';
  children: React.ReactNode;
};

/**
 * Overlay menu below a screen header, with a backdrop that closes it; scrolls when large text makes it taller than the screen.
 */
export function DropdownMenu({ onClose, top, align = 'full', children }: DropdownMenuProps): React.ReactNode {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottom = useFloatingBottomInset(12);

  const styles = StyleSheet.create({
    area: {
      alignItems: align === 'end' ? 'flex-end' : 'stretch',
      bottom,
      elevation: 8,
      left: 14,
      position: 'absolute',
      right: 14,
      top: top ?? (Platform.OS === 'ios' ? insets.top + 112 : 8),
      zIndex: 1001,
    },
    backdrop: {
      bottom: 0,
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
      zIndex: 1000,
    },
    menu: {
      backgroundColor: colors.accentBackground,
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      elevation: 8,
      flexShrink: 1,
      overflow: 'hidden',
      shadowColor: colors.black,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 4,
      ...(align === 'end' ? { maxWidth: 280, minWidth: 200 } : {}),
    },
    scroll: {
      // ScrollView grows by default, which would stretch the menu to the bottom of the screen.
      flexGrow: 0,
    },
  });

  return (
    <>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
      <View style={styles.area} pointerEvents="box-none">
        <View style={styles.menu}>
          <ScrollView style={styles.scroll} alwaysBounceVertical={false} persistentScrollbar>
            {children}
          </ScrollView>
        </View>
      </View>
    </>
  );
}
