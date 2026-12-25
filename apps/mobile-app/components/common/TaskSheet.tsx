import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { StackActions, useFrameSize, useRoute } from 'expo-router/react-navigation';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useHidesTabBar } from '@/hooks/layout/useBottomBar';
import { useStackDispatch } from '@/hooks/layout/useTwoPane';
import { useColors } from '@/hooks/useColorScheme';

import { defaultHeaderOptions } from '@/components/themed/ThemedHeader';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

import type { ThemeColors } from '@/constants/Colors';
import type { UiIconName } from '@aliasvault/models/icons';

/*
 * A task sheet shows a scoped task or detail over the current screen, in one of three sizes:
 * - full: a full height sheet on iOS and a full screen page on Android, like the Wi-Fi share screens of both systems;
 * - half: opens at half height and scrolls; iOS can drag it to full height, Android keeps it a half height Material bottom sheet
 *   (a full height Android sheet reaches under the status bar);
 * - fit: sized to its content, such as one input field; a native sheet on both, which iOS keeps above the keyboard.
 * A page is no sheet: a pushed page under the native header, such as a settings option list; its content lays itself out as a screen.
 */

/** Time an iOS sheet takes to slide away after its route is gone; iOS cannot present anything else before. */
const IOS_SHEET_DISMISS_DELAY_MS = 400;

/** Route name of the generic task sheet screen, in every stack that registers it. */
export const TASK_SHEET_ROUTE = 'task-sheet';

/** How much of the screen a task sheet takes; see the comment at the top of this file. */
export type TaskSheetSize = 'full' | 'half' | 'fit' | 'page';

/** The confirming action of a task sheet (Save, Add); without one the sheet only has a close button. */
export type TaskSheetAction = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
};

type TaskSheetContent = {
  title: string;
  primaryAction?: TaskSheetAction;
  /** An action runs: the person cannot close the sheet, and the confirming action shows a spinner. */
  busy?: boolean;
  /** Wrap the content in a scroll view; leave off for content that lays itself out (centered, own list). */
  scrollable?: boolean;
  testID?: string;
  children: React.ReactNode;
};

type TaskSheetProps = TaskSheetContent & {
  isOpen: boolean;
  /** Called when the person closes the sheet (close button, swipe down, back), not when isOpen turns false. */
  onClose: () => void;
  /** Called once the sheet is gone, however it closed. */
  onDismiss?: () => void;
  /** Defaults to full; fixed once the sheet is open. */
  size?: TaskSheetSize;
};

type Entry = {
  content: TaskSheetContent;
  /** Set by the route once mounted. */
  dismiss?: () => void;
  /** Closed by the opener before the route mounted. */
  isClosed: boolean;
  onGone: () => void;
  listeners: Set<() => void>;
};

const entries = new Map<string, Entry>();
let nextId = 1;

/**
 * Notify the route showing an entry that its content changed.
 */
const notify = (entry: Entry): void => entry.listeners.forEach(listener => listener());

/**
 * The size a task-sheet route was pushed with.
 */
const sizeOf = (params: unknown): TaskSheetSize => {
  const size = (params as { size?: string } | undefined)?.size;
  return size === 'half' || size === 'fit' || size === 'page' ? size : 'full';
};

/**
 * Whether a task sheet of this size shows under a page header instead of a sheet header.
 */
const hasPageHeaderFor = (size: TaskSheetSize): boolean => size === 'page' || (Platform.OS === 'android' && size === 'full');

/**
 * A task sheet, shown while isOpen is true; see the comment at the top of this file.
 */
export function TaskSheet({ isOpen, onClose, onDismiss, size = 'full', ...content }: TaskSheetProps): null {
  const dispatch = useStackDispatch();
  const idRef = useRef<string | null>(null);
  const contentRef = useRef(content);
  const sizeRef = useRef(size);
  const onCloseRef = useRef(onClose);
  const onDismissRef = useRef(onDismiss);
  contentRef.current = content;
  sizeRef.current = size;
  onCloseRef.current = onClose;
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (isOpen && !idRef.current) {
      const id = String(nextId++);
      idRef.current = id;
      entries.set(id, {
        content: contentRef.current,
        isClosed: false,
        listeners: new Set(),
        /**
         * The route is gone: tell the opener when the person closed it.
         */
        onGone: (): void => {
          if (idRef.current === id) {
            idRef.current = null;
            onCloseRef.current();
          }
          onDismissRef.current?.();
        },
      });
      dispatch(StackActions.push(TASK_SHEET_ROUTE, { id, size: sizeRef.current }));
    } else if (!isOpen && idRef.current) {
      closeEntry(idRef.current);
      idRef.current = null;
    }
  }, [isOpen, dispatch]);

  // Keep the route showing the opener's latest content and callbacks.
  useEffect(() => {
    const entry = idRef.current ? entries.get(idRef.current) : undefined;
    if (entry) {
      entry.content = content;
      notify(entry);
    }
  });

  // Close the sheet when the opener goes away.
  useEffect(() => (): void => {
    if (idRef.current) {
      closeEntry(idRef.current);
      idRef.current = null;
    }
  }, []);

  return null;
}

/**
 * Close an open sheet from the opener's side.
 */
function closeEntry(id: string): void {
  const entry = entries.get(id);
  if (!entry) {
    return;
  }
  entry.isClosed = true;
  entry.dismiss?.();
}

/**
 * Defers an action until a task sheet is gone: `runAfterDismiss` keeps it, `onDismiss` (the sheet's prop) runs it. For actions that
 * present something of their own (a scanner, a share sheet, another sheet), which iOS cannot do while the sheet still slides away.
 */
export function useAfterTaskSheetDismiss(): { runAfterDismiss: (action: () => void) => void; onDismiss: () => void } {
  const actionRef = useRef<(() => void) | null>(null);
  const runAfterDismiss = useCallback((action: () => void): void => {
    actionRef.current = action;
  }, []);
  const onDismiss = useCallback((): void => {
    const action = actionRef.current;
    actionRef.current = null;
    if (!action) {
      return;
    }
    if (Platform.OS === 'ios') {
      setTimeout(action, IOS_SHEET_DISMISS_DELAY_MS);
    } else {
      action();
    }
  }, []);
  return { runAfterDismiss, onDismiss };
}

/**
 * The color of raised content in a task sheet (grouped rows, inputs): the raised modal surface in a sheet, the card color of the
 * settings screen on a full Android page, which has the normal app background.
 */
export function taskSheetRaisedColor(colors: ThemeColors, size: TaskSheetSize = 'full'): string {
  return hasPageHeaderFor(size) ? colors.accentBackground : colors.modalSurfaceRaised;
}

type TaskSheetSectionProps = {
  children: React.ReactNode;
  /** The size of the sheet it is in; defaults to full. */
  size?: TaskSheetSize;
};

/**
 * A card in a task sheet around input fields, as on the item form: inputs have the app background, which the sheet itself can have.
 */
export function TaskSheetSection({ children, size = 'full' }: TaskSheetSectionProps): React.ReactNode {
  const colors = useColors();
  return <View style={[styles.section, { backgroundColor: taskSheetRaisedColor(colors, size) }]}>{children}</View>;
}

/** One row of a TaskSheetOptionList. */
export type TaskSheetOption = {
  key: string;
  label: string;
  icon: UiIconName;
  onPress: () => void;
  testID?: string;
};

/**
 * A grouped list of one-tap options in a fit task sheet, such as the fields Add Field can add.
 */
export function TaskSheetOptionList({ options }: { options: TaskSheetOption[] }): React.ReactNode {
  const colors = useColors();
  return (
    <View style={[styles.optionGroup, { backgroundColor: taskSheetRaisedColor(colors, 'fit') }]}>
      {options.map((option, index) => (
        <React.Fragment key={option.key}>
          {index > 0 && <View style={[styles.optionSeparator, { backgroundColor: colors.accentBorder }]} />}
          <Pressable style={({ pressed }) => [styles.optionRow, Platform.OS === 'ios' && pressed && { backgroundColor: colors.accentBorder }]} android_ripple={{ color: colors.accentBorder }} onPress={option.onPress} accessibilityRole="button" testID={option.testID}>
            <UiIcon name={option.icon} size={22} color={colors.textMuted} />
            <ThemedText style={[styles.optionText, { color: colors.text }]}>{option.label}</ThemedText>
          </Pressable>
        </React.Fragment>
      ))}
    </View>
  );
}

/**
 * Screen options for the task-sheet route, the one registration each stack needs: `<Stack.Screen name="task-sheet" options={...} />`.
 */
export function taskSheetScreenOptions(colors: ThemeColors): (props: { route: { params?: unknown } }) => Record<string, unknown> {
  return ({ route }) => {
    const size = sizeOf(route.params);
    if (size === 'page') {
      return { ...defaultHeaderOptions, title: '' };
    }
    if (size === 'full') {
      return Platform.OS === 'ios'
        ? { presentation: 'formSheet', sheetAllowedDetents: [1.0], headerShown: false, contentStyle: { backgroundColor: colors.modalSurface } }
        : { ...defaultHeaderOptions, title: '' };
    }
    const halfDetents = Platform.OS === 'ios' ? [0.5, 1.0] : [0.5];
    return {
      presentation: 'formSheet',
      sheetAllowedDetents: size === 'fit' ? 'fitToContents' : halfDetents,
      // iOS draws the grabber; Android has none, so the screen draws a Material drag handle.
      sheetGrabberVisible: true,
      sheetCornerRadius: Platform.OS === 'android' ? 28 : undefined,
      headerShown: false,
      contentStyle: { backgroundColor: colors.modalSurface },
    };
  };
}

/**
 * The task-sheet route: shows the content of the TaskSheet that pushed it, under its own sheet header, or the page header of a full
 * Android task sheet.
 */
export function TaskSheetScreen(): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const navigation = useNavigation();
  const routeKey = useRoute().key;
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  // The height of the stack: an Android sheet opens inside it (above the tab bar), an iOS sheet over the whole window.
  const stackHeight = useFrameSize(frame => frame.height);
  const params = useLocalSearchParams<{ id: string; size?: string }>();
  const { id } = params;
  const size = sizeOf(params);
  const hasPageHeader = hasPageHeaderFor(size);
  const subscribe = useCallback((listener: () => void): (() => void) => {
    const entry = entries.get(id);
    entry?.listeners.add(listener);
    return (): void => {
      entry?.listeners.delete(listener);
    };
  }, [id]);
  const content = useSyncExternalStore(subscribe, () => entries.get(id)?.content);
  // A full Android task page covers the bottom navigation, as a Material full-screen dialog does (an iOS sheet covers it anyway).
  useHidesTabBar(routeKey, Platform.OS === 'android' && size === 'full');
  const action = content?.primaryAction;
  const isBusy = content?.busy === true;

  useEffect(() => {
    const entry = entries.get(id);
    if (!entry || entry.isClosed) {
      // Restored after a restart, or closed by the opener before this route mounted.
      navigation.goBack();
      if (entry) {
        entries.delete(id);
        entry.onGone();
      }
      return;
    }
    /**
     * Close this sheet for the opener, unless the stack already removed it (a tab tapped to pop to its root unmounts the opener too).
     */
    entry.dismiss = (): void => {
      if (navigation.getState()?.routes.some(route => route.key === routeKey)) {
        navigation.goBack();
      }
    };
    return (): void => {
      entries.delete(id);
      entry.onGone();
    };
  }, [id, navigation, routeKey]);

  /*
   * While the action runs the person cannot close the sheet (no swipe down, back or close button); the opener still can, as when a
   * save closes it before its busy flag is cleared.
   */
  useEffect(() => {
    if (!isBusy || Platform.OS === 'ios') {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return (): void => subscription.remove();
  }, [isBusy]);

  useLayoutEffect(() => {
    if (Platform.OS === 'ios') {
      navigation.setOptions({ gestureEnabled: !isBusy });
    }
    if (!hasPageHeader) {
      return;
    }
    navigation.setOptions({
      title: content?.title ?? '',
      headerBackVisible: !isBusy,
      /**
       * The confirming action as a text button, like a Material full-screen dialog.
       */
      headerRight: action ? (): React.ReactNode => renderAndroidAction() : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- renderAndroidAction only reads the dependencies below
  }, [navigation, hasPageHeader, content?.title, action, isBusy, colors.primary]);

  /**
   * The confirming action as a text button: in the Android page header, or the header of an Android sheet.
   */
  const renderAndroidAction = (): React.ReactNode => action && (
    <Pressable style={styles.androidActionButton} onPress={action.onPress} disabled={action.disabled || isBusy} hitSlop={8} android_ripple={{ color: colors.accentBorder, borderless: true, radius: 32 }} accessibilityRole="button" accessibilityLabel={action.label} testID="task-sheet-action">
      {isBusy ? <ActivityIndicator color={colors.primary} size="small" /> : <Text style={[styles.androidAction, { color: colors.primary }, action.disabled && styles.disabled]}>{action.label}</Text>}
    </Pressable>
  );

  if (!content) {
    return null;
  }

  if (size === 'page') {
    return <View style={[styles.flex, { backgroundColor: colors.background }]} testID={content.testID}>{content.children}</View>;
  }

  const isFit = size === 'fit';
  const contentStyle = [styles.content, hasPageHeader && styles.contentBelowPageHeader];
  const body = content.scrollable ? (
    <ScrollView style={isFit ? styles.fitScroll : styles.flex} contentContainerStyle={[contentStyle, styles.scrollContent]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets={!isFit} nestedScrollEnabled>
      {content.children}
    </ScrollView>
  ) : (
    <View style={[contentStyle, isFit ? styles.fitContent : styles.flex]}>{content.children}</View>
  );

  return (
    // A sheet sized to its content scrolls once it would be taller than the space it opens in.
    <View style={[isFit ? { maxHeight: (Platform.OS === 'ios' ? windowHeight : stackHeight) - insets.top - 24 } : styles.flex, { backgroundColor: hasPageHeader ? colors.background : colors.modalSurface }]} testID={content.testID}>
      {Platform.OS === 'ios' && (
        <View style={styles.sheetHeader}>
          <ThemedText style={[styles.sheetTitle, { color: colors.text }]} numberOfLines={1}>{content.title}</ThemedText>
          {/* With a confirming action, close is the cancel on the leading edge and the action the trailing one; else close trails. */}
          <Pressable style={[styles.iosButton, action ? styles.leading : styles.trailing, { backgroundColor: colors.textMuted + '1F' }, isBusy && styles.disabled]} onPress={() => navigation.goBack()} disabled={isBusy} hitSlop={8} accessibilityRole="button" accessibilityLabel={action ? t('common.cancel') : t('common.close')}>
            <Ionicons name="close" size={22} color={colors.textMuted} />
          </Pressable>
          {action && (
            <Pressable style={[styles.iosButton, styles.trailing, { backgroundColor: colors.primary }, (action.disabled && !isBusy) && styles.disabled]} onPress={action.onPress} disabled={action.disabled || isBusy} hitSlop={8} accessibilityRole="button" accessibilityLabel={action.label} testID="task-sheet-action">
              {isBusy ? <ActivityIndicator color={colors.primarySurfaceText} size="small" /> : <Ionicons name="checkmark" size={22} color={colors.primarySurfaceText} />}
            </Pressable>
          )}
        </View>
      )}
      {/* An Android sheet closes by dragging, tapping outside or going back, so it has a drag handle instead of a close button. */}
      {Platform.OS === 'android' && !hasPageHeader && (
        <>
          <View style={[styles.dragHandle, { backgroundColor: colors.textMuted }]} />
          <View style={[styles.sheetHeader, styles.androidSheetHeader]}>
            <ThemedText style={[styles.sheetTitle, action && styles.androidTitleWithAction, { color: colors.text }]} numberOfLines={1}>{content.title}</ThemedText>
            {action && <View style={styles.trailing}>{renderAndroidAction()}</View>}
          </View>
        </>
      )}
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  androidAction: {
    fontSize: 16,
    fontWeight: '600',
  },
  androidActionButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 12,
  },
  androidSheetHeader: {
    marginTop: 0,
  },
  androidTitleWithAction: {
    paddingHorizontal: 88,
  },
  content: {
    paddingHorizontal: 16,
  },
  contentBelowPageHeader: {
    paddingTop: 16,
  },
  disabled: {
    opacity: 0.4,
  },
  dragHandle: {
    alignSelf: 'center',
    borderRadius: 2,
    height: 4,
    marginVertical: 22,
    opacity: 0.4,
    width: 32,
  },
  fitContent: {
    paddingBottom: Platform.OS === 'ios' ? 16 : 24,
  },
  fitScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  flex: {
    flex: 1,
  },
  iosButton: {
    alignItems: 'center',
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  leading: {
    left: 0,
    position: 'absolute',
  },
  optionGroup: {
    borderRadius: Platform.OS === 'ios' ? 12 : 16,
    overflow: 'hidden',
  },
  optionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 16,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  // Starts at the option text: the row padding, the icon and the gap.
  optionSeparator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16 + 22 + 16,
  },
  optionText: {
    flex: 1,
    fontSize: 16,
  },
  scrollContent: {
    paddingBottom: 32,
  },
  section: {
    borderRadius: Platform.OS === 'ios' ? 12 : 16,
    padding: 16,
  },
  sheetHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 16,
    marginVertical: 16,
    minHeight: 44,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '600',
    paddingHorizontal: 56,
    textAlign: 'center',
  },
  trailing: {
    position: 'absolute',
    right: 0,
  },
});
