import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Linking, Platform } from 'react-native';
import 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import '@/platform/CryptoPolyfill';
import '@/platform/IgnoredWarnings';
import '@/platform/MobilePlatform';
import { pendingImportDeepLink } from '@/utils/CredentialExchange';
import { resolveDeepLink } from '@/utils/DeepLinkResolver';
import { clearTempDirectories } from '@/utils/FileUtility';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';

import SpaceMono from '@/assets/fonts/SpaceMono-Regular.ttf';
import { AppToaster } from '@/components/AppToaster';
import { defaultHeaderOptions } from '@/components/themed/ThemedHeader';
import { StackScreen } from '@/components/ui/StackScreenLayout';
import { AppProvider } from '@/context/AppContext';
import { AuthProvider } from '@/context/AuthContext';
import { CapabilityProvider } from '@/context/CapabilityContext';
import { ClipboardCountdownProvider } from '@/context/ClipboardCountdownContext';
import { DbProvider } from '@/context/DbContext';
import { DialogProvider } from '@/context/DialogContext';
import { DisplayFormatProvider } from '@/context/DisplayFormatContext';
import { NavigationProvider, useNavigation } from '@/context/NavigationContext';
import { WebApiProvider } from '@/context/WebApiContext';
import { initI18n, useSystemLanguage } from '@/i18n';
import { runStartupMigrations } from '@/migrations';

SplashScreen.preventAutoHideAsync();

/**
 * Screens whose header gradient spans the full width; they pad their own content by the horizontal safe area.
 */
const FULL_WIDTH_SCREENS = new Set(['login', 'unlock', 'upgrade', 'vault-error']);

/**
 * Screen layout of the root stack: keeps screens inside the horizontal safe area, except the tab navigator (each tab's stack insets its own screens) and FULL_WIDTH_SCREENS.
 * Screens outside the tab navigator have no tab bar.
 */
function rootScreenLayout({ route, children }: { route: { key: string; name: string }; children: React.ReactElement }): React.ReactElement {
  if (route.name === '(tabs)') {
    return children;
  }
  return <StackScreen routeKey={route.key} isTabBarVisible={false} horizontalInsets={!FULL_WIDTH_SCREENS.has(route.name)}>{children}</StackScreen>;
}

/**
 * Root layout navigation.
 */
function RootLayoutNav() : React.ReactNode {
  const colorScheme = useColorScheme();
  const colors = useColors();
  const router = useRouter();
  const pathname = usePathname();
  const navigation = useNavigation();

  const hasBooted = useRef(false);
  const splashHidden = useRef(false);
  const { bootHandled } = navigation;

  useSystemLanguage();

  useEffect(() => {
    if (hasBooted.current) {
      return;
    }
    hasBooted.current = true;

    // Remove plaintext files an earlier export, import or opened attachment left behind.
    clearTempDirectories();

    /**
     * Initialize i18n and inspect the cold-start deep link in parallel.
     * One-time startup migrations run here too.
     * If a deep link is detected, set the return URL so after succesful
     * initialization, the app will navigate to the deep link target.
     */
    (async (): Promise<void> => {
      const [, initialUrl] = await Promise.all([initI18n(), Linking.getInitialURL(), runStartupMigrations()]);

      const resolved = await resolveDeepLink(initialUrl ?? await pendingImportDeepLink());
      if (resolved) {
        navigation.setReturnUrl(resolved);
      }
      router.replace('/initialize');

      navigation.markBootHandled();
    })();
  }, [navigation, router]);

  useEffect(() => {
    if (splashHidden.current || !bootHandled || !pathname || pathname === '/') {
      return;
    }
    splashHidden.current = true;
    SplashScreen.hideAsync();
  }, [bootHandled, pathname]);

  const customDefaultTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      primary: colors.primary,
      background: colors.background,
    },
  };

  const customDarkTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      primary: colors.primary,
      background: colors.background,
    },
  };

  return (
    <ThemeProvider value={colorScheme === 'dark' ? customDarkTheme : customDefaultTheme}>
      <Stack
        screenLayout={rootScreenLayout}
        screenOptions={{
          headerShown: true,
          animation: 'none',
          headerTransparent: Platform.OS === 'ios',
          headerStyle: {
            backgroundColor: colors.accentBackground,
          },
          headerTintColor: colors.primary,
          headerTitleStyle: {
            color: colors.text,
          },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="initialize" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="server-settings/index" options={{ headerBackButtonDisplayMode: 'minimal' }} />
        <Stack.Screen name="server-settings/advanced" options={{ headerBackButtonDisplayMode: 'minimal' }} />
        <Stack.Screen name="reinitialize" options={{ headerShown: false }} />
        <Stack.Screen name="unlock" options={{ headerShown: false }} />
        <Stack.Screen name="upgrade" options={{ headerShown: false }} />
        <Stack.Screen name="vault-error" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="open/[...path]" options={{ headerShown: false }} />
        <Stack.Screen
          name="fullscreen-value"
          options={({ route }) => ({
            title: (route.params as { title?: string } | undefined)?.title ?? '',
            presentation: 'fullScreenModal',
            animation: 'fade',
            gestureEnabled: false,
            headerBackVisible: false,
            ...defaultHeaderOptions,
          })}
        />
        <Stack.Screen name="+not-found" />
      </Stack>
      <AppToaster />
    </ThemeProvider>
  );
}

/**
 * Root layout.
 */
export default function RootLayout() : React.ReactNode {
  const [loaded] = useFonts({
    SpaceMono: SpaceMono,
  });

  if (!loaded) {
    return null;
  }

  return (
    <NavigationProvider>
      <DbProvider>
        <AuthProvider>
          <CapabilityProvider>
            <DisplayFormatProvider>
              <WebApiProvider>
                <AppProvider>
                  <ClipboardCountdownProvider>
                    <DialogProvider>
                      <GestureHandlerRootView>
                        <RootLayoutNav />
                      </GestureHandlerRootView>
                    </DialogProvider>
                  </ClipboardCountdownProvider>
                </AppProvider>
              </WebApiProvider>
            </DisplayFormatProvider>
          </CapabilityProvider>
        </AuthProvider>
      </DbProvider>
    </NavigationProvider>
  );
}
