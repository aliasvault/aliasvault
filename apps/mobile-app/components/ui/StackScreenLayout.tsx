import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isTabBarVisibleUnder, useReportTabBarVisible } from '@/hooks/layout/useBottomBar';
import { useColors } from '@/hooks/useColorScheme';

type StackScreenLayoutProps = {
  children: React.ReactNode;
  horizontalInsets?: boolean;
};

/**
 * Keeps the content of a stack screen inside the horizontal safe area (the iPhone Duo bar rail, the notch in landscape) while the background fills the screen.
 */
export function StackScreenLayout({ children, horizontalInsets = true }: StackScreenLayoutProps): React.ReactNode {
  const colors = useColors();
  return <SafeAreaView edges={horizontalInsets ? ['left', 'right'] : []} style={[styles.container, { backgroundColor: colors.background }]}>{children}</SafeAreaView>;
}

type StackScreenProps = StackScreenLayoutProps & {
  routeKey: string;
  isTabBarVisible: boolean;
};

/**
 * A screen of a stack navigator: its StackScreenLayout, and while it has focus the report whether the tab bar shows under it.
 */
export function StackScreen({ routeKey, isTabBarVisible, ...layout }: StackScreenProps): React.ReactNode {
  useReportTabBarVisible(routeKey, isTabBarVisible);
  return <StackScreenLayout {...layout} />;
}

/**
 * The `screenLayout` of a tab's Stack: wraps every screen in a StackScreen.
 */
export function stackScreenLayout({ route, options, children }: { route: { key: string }; options: { presentation?: string }; children: React.ReactElement }): React.ReactElement {
  return <StackScreen routeKey={route.key} isTabBarVisible={isTabBarVisibleUnder(options)}>{children}</StackScreen>;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
