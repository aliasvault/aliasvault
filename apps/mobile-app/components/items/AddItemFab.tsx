import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { BlurView } from 'expo-blur';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Modal, Platform, Pressable, StatusBar, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';

import type { UiIconName } from '@aliasvault/models/icons';
import type { ItemType } from '@aliasvault/models/vault';
import { HapticsUtility } from '@/utils/HapticsUtility';

import { useColorScheme, useColors } from '@/hooks/useColorScheme';
import { useFloatingBottomInset } from '@/hooks/useFloatingBottomInset';
import { useToastVisible } from '@/hooks/useToastVisible';

import { ModalBackdrop } from '@/components/common/ModalBackdrop';
import { PRIMARY_ITEM_TYPE_OPTIONS } from '@/components/items/ItemTypeOptions';
import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { UiIcon } from '@/components/ui/UiIcon';

const FAB_SIZE = 56;
const MENU_GAP = 12;

/** How far the button moves up while a toast shows: a one-line toast (54pt) plus a gap, as both sit 16pt above the tab bar. */
const TOAST_LIFT = 66;

/**
 * A row of the menu: an item type, or the "More" entry.
 */
type MenuRow = {
  key: string;
  label: string;
  icon: UiIconName;
  testID: string;
  onPress: () => void;
  muted?: boolean;
};

/**
 * A position in the window.
 */
type Point = {
  x: number;
  y: number;
};

type AddItemFabProps = {
  onSelectType: (type: ItemType) => void;
  onShowAllTypes: () => void;
  testID?: string;
};

/**
 * Floating action button that pops out the common item types, and "More" for the list of all types.
 */
export const AddItemFab: React.FC<AddItemFabProps> = ({ onSelectType, onShowAllTypes, testID }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const colorScheme = useColorScheme();

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isToastVisible = useToastVisible();
  const toastOffset = useRef(new Animated.Value(0)).current;

  /**
   * Move the button up out of the way of a toast, and back down once it is gone.
   */
  useEffect(() => {
    Animated.timing(toastOffset, {
      toValue: isToastVisible ? -TOAST_LIFT : 0,
      duration: 250,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [isToastVisible, toastOffset]);

  const [isMounted, setIsMounted] = useState(false);
  const [backdropOffset, setBackdropOffset] = useState<Point | null>(null);
  // Android: where the button sits in the window, and where the modal sits, to draw a copy of the button in the modal.
  const [fabWindowPosition, setFabWindowPosition] = useState<Point | null>(null);
  const [modalOrigin, setModalOrigin] = useState<Point | null>(null);
  const rootRef = useRef<ViewInstance>(null);
  const fabHostRef = useRef<ViewInstance>(null);
  const modalRootRef = useRef<ViewInstance>(null);
  const isOpenRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;
  const rowProgress = useRef(Array.from({ length: PRIMARY_ITEM_TYPE_OPTIONS.length + 1 }, () => new Animated.Value(0))).current;

  /**
   * Measure where this component sits in the window so the iOS backdrop can cover the
   * full screen, including the padding of the screen container it is rendered in.
   */
  const measureBackdrop = useCallback((): void => {
    rootRef.current?.measureInWindow((x, y) => {
      setBackdropOffset({ x: -x, y: -y });
    });
  }, []);

  /**
   * Measure where the Android modal sits in the window, to place the button copy over the real button.
   */
  const measureModalOrigin = useCallback((): void => {
    modalRootRef.current?.measureInWindow((x, y) => setModalOrigin({ x, y }));
  }, []);

  /**
   * Mount the menu and unfurl the rows outwards from the button.
   */
  const show = useCallback((): void => {
    setIsMounted(true);
    Animated.parallel([
      Animated.timing(progress, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      // Android pills unfurl one by one; the rows nearest the button lead so the
      // menu appears to grow out of it. iOS animates the card as a whole instead.
      ...(Platform.OS === 'android' ? [
        Animated.stagger(35, [...rowProgress].reverse().map(value => Animated.spring(value, {
          toValue: 1,
          damping: 14,
          stiffness: 220,
          mass: 0.6,
          useNativeDriver: true,
        }))),
      ] : []),
    ]).start();
  }, [progress, rowProgress]);

  /**
   * Open the menu; on Android after measuring the button, which the modal draws a copy of.
   */
  const open = useCallback((): void => {
    isOpenRef.current = true;
    HapticsUtility.impact();
    if (Platform.OS === 'android') {
      fabHostRef.current?.measureInWindow((x, y) => {
        setFabWindowPosition({ x, y });
        show();
      });
      return;
    }
    show();
  }, [show]);

  /**
   * Close the menu and unmount it once the exit animation has finished.
   */
  const close = useCallback((): void => {
    isOpenRef.current = false;

    Animated.parallel([
      Animated.timing(progress, {
        toValue: 0,
        duration: 130,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      ...rowProgress.map(value => Animated.timing(value, {
        toValue: 0,
        duration: 110,
        useNativeDriver: true,
      })),
    ]).start(() => {
      if (!isOpenRef.current) {
        setIsMounted(false);
        setModalOrigin(null);
      }
    });
  }, [progress, rowProgress]);

  /**
   * Close the menu and report the picked type to the parent screen.
   */
  const handleSelect = useCallback((type: ItemType): void => {
    close();
    onSelectType(type);
  }, [close, onSelectType]);

  /**
   * Close the menu and open the list of all item types.
   */
  const openAllTypes = useCallback((): void => {
    close();
    onShowAllTypes();
  }, [close, onShowAllTypes]);

  /**
   * Toggle the menu open or closed.
   */
  const handleFabPress = useCallback((): void => {
    if (isOpenRef.current) {
      close();
    } else {
      open();
    }
  }, [close, open]);

  const fabBottom = useFloatingBottomInset(16);

  const styles = StyleSheet.create({
    root: {
      zIndex: 1000,
    },
    backdropBox: {
      height: windowHeight,
      left: backdropOffset?.x ?? 0,
      position: 'absolute',
      top: backdropOffset?.y ?? 0,
      width: windowWidth,
    },
    fabHost: {
      bottom: fabBottom,
      height: FAB_SIZE,
      position: 'absolute',
      right: 16,
      width: FAB_SIZE,
      zIndex: 1000,
    },
    fab: {
      alignItems: 'center',
      backgroundColor: colors.primary,
      borderRadius: FAB_SIZE / 2,
      elevation: 4,
      height: FAB_SIZE,
      justifyContent: 'center',
      shadowColor: colors.black,
      shadowOffset: {
        width: 0,
        height: 2,
      },
      shadowOpacity: 0.25,
      shadowRadius: 3.84,
      width: FAB_SIZE,
    },
    fabIcon: {
      color: colors.primarySurfaceText,
      fontSize: 24,
    },
    menu: {
      alignItems: 'flex-end',
      bottom: fabBottom + FAB_SIZE + MENU_GAP,
      position: 'absolute',
      right: 16,
      zIndex: 1000,
    },
    /* Android: the column the pills stack in, from the top of the modal down to just above the button. */
    pillColumn: {
      alignItems: 'flex-end',
      justifyContent: 'flex-end',
      left: 0,
      position: 'absolute',
      top: 0,
    },
    /* Android: separate pills stacked above the button. */
    pill: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderColor: colors.accentBorder,
      borderRadius: 24,
      borderWidth: 1,
      elevation: 3,
      flexDirection: 'row',
      gap: 10,
      overflow: 'hidden',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    pillRow: {
      marginBottom: 10,
    },
    pillText: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '500',
    },
    /* iOS: single grouped card, like a native context menu. */
    cardShadow: {
      backgroundColor: colors.accentBackground,
      borderRadius: 14,
      minWidth: 220,
      shadowColor: colors.black,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: colorScheme === 'dark' ? 0.6 : 0.22,
      shadowRadius: 18,
    },
    card: {
      borderColor: colors.accentBorder,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      overflow: 'hidden',
    },
    cardRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 13,
    },
    cardRowText: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
    },
    cardSeparator: {
      backgroundColor: colors.accentBorder,
      height: StyleSheet.hairlineWidth,
      marginLeft: 16,
    },
    mutedText: {
      color: colors.textMuted,
    },
  });

  const rotate = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '45deg'],
  });

  const rows: MenuRow[] = PRIMARY_ITEM_TYPE_OPTIONS.map(option => ({
    key: option.type,
    label: t(option.titleKey),
    icon: option.icon,
    testID: `add-item-type-${option.type}`,
    onPress: () => handleSelect(option.type),
  }));
  rows.push({ key: 'more', label: t('common.more'), icon: 'dots-horizontal', testID: 'add-item-type-more', onPress: openAllTypes, muted: true });

  /* The native button routes a tap to the child under the finger; the icon must not take it. */
  const fabIcon = (
    <Animated.View style={{ transform: [{ rotate }] }} pointerEvents="none">
      <MaterialIcons name="add" style={styles.fabIcon} />
    </Animated.View>
  );

  /**
   * Render the Android FAB menu: one pill per row, staggered out of the button.
   */
  const renderPills = (): React.ReactNode => rows.map((row, index) => (
    <Animated.View
      key={row.key}
      style={[
        styles.pillRow,
        {
          opacity: rowProgress[index],
          transform: [
            {
              translateY: rowProgress[index].interpolate({
                inputRange: [0, 1],
                outputRange: [16, 0],
              }),
            },
            {
              scale: rowProgress[index].interpolate({
                inputRange: [0, 1],
                outputRange: [0.85, 1],
              }),
            },
          ],
        },
      ]}
    >
      <Pressable style={styles.pill} onPress={row.onPress} android_ripple={{ color: colors.accentBorder }} accessibilityRole="button" testID={row.testID}>
        <UiIcon name={row.icon} size={20} color={row.muted ? colors.textMuted : colors.primary} />
        <ThemedText style={[styles.pillText, row.muted && styles.mutedText]}>{row.label}</ThemedText>
      </Pressable>
    </Animated.View>
  ));

  /**
   * Render the iOS card menu: a single grouped list scaling out of the button corner.
   */
  const renderCard = (): React.ReactNode => (
    <Animated.View
      style={[
        styles.cardShadow,
        {
          opacity: progress,
          transform: [
            {
              translateX: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [18, 0],
              }),
            },
            {
              scale: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0.85, 1],
              }),
            },
          ],
        },
      ]}
    >
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={row.key}>
            {index > 0 && <View style={styles.cardSeparator} />}
            <RobustPressable
              style={styles.cardRow}
              onPress={row.onPress}
              hitSlop={0}
              testID={row.testID}
            >
              <ThemedText style={[styles.cardRowText, row.muted && styles.mutedText]}>{row.label}</ThemedText>
              <UiIcon name={row.icon} size={20} color={row.muted ? colors.textMuted : colors.primary} />
            </RobustPressable>
          </View>
        ))}
      </View>
    </Animated.View>
  );

  /**
   * Render the iOS menu in the screen: a blurred backdrop over the content, and the card above the button.
   */
  const renderIosMenu = (): React.ReactNode => (
    <>
      <Animated.View style={[styles.backdropBox, { opacity: progress }]}>
        <BlurView intensity={18} tint={colorScheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Pressable style={styles.backdropBox} onPress={close} accessibilityLabel={t('common.close')} />
      <Animated.View style={[styles.menu, { transform: [{ translateY: toastOffset }] }]} pointerEvents="box-none">
        {renderCard()}
      </Animated.View>
    </>
  );

  // The button's position in the modal, once both the button and the modal are measured.
  const fabInModal = fabWindowPosition && modalOrigin ? { x: fabWindowPosition.x - modalOrigin.x, y: fabWindowPosition.y - modalOrigin.y } : null;

  /**
   * Render the Android menu in a modal over the whole screen: the shared modal backdrop, the pills, and a copy of the button that closes the menu.
   */
  const renderAndroidMenu = (): React.ReactNode => (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <StatusBar barStyle="light-content" />
      <View ref={modalRootRef} style={StyleSheet.absoluteFill} onLayout={measureModalOrigin}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]} pointerEvents="none">
          <ModalBackdrop />
        </Animated.View>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t('common.close')} />
        {fabInModal && (
          <>
            <View style={[styles.pillColumn, { width: fabInModal.x + FAB_SIZE, height: fabInModal.y - MENU_GAP }]} pointerEvents="box-none">
              {renderPills()}
            </View>
            <Pressable style={[styles.fab, { position: 'absolute', left: fabInModal.x, top: fabInModal.y }]} onPress={close} accessibilityRole="button" accessibilityLabel={t('common.close')}>
              {fabIcon}
            </Pressable>
          </>
        )}
      </View>
    </Modal>
  );

  return (
    <View
      ref={rootRef}
      style={[StyleSheet.absoluteFill, styles.root]}
      onLayout={measureBackdrop}
      pointerEvents="box-none"
    >
      {isMounted && (Platform.OS === 'ios' ? renderIosMenu() : renderAndroidMenu())}

      {/*
        * The gesture handler button leaves Android's native touch unclaimed, so a tap would also reach native views below it
        * (the item row menu button). The host claims it; hitSlop stays 0 so the button never reacts outside the host.
        */}
      <Animated.View ref={fabHostRef} style={[styles.fabHost, { transform: [{ translateY: toastOffset }] }]} collapsable={false}>
        <RobustPressable style={styles.fab} onPress={handleFabPress} hitSlop={0} testID={testID}>
          {fabIcon}
        </RobustPressable>
      </Animated.View>
    </View>
  );
};
