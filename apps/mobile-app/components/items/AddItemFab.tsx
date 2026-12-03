import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { BlurView } from 'expo-blur';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, BackHandler, Easing, Platform, Pressable, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';

import type { UiIconName } from '@aliasvault/models/icons';
import type { ItemType } from '@aliasvault/models/vault';
import { HapticsUtility } from '@/utils/HapticsUtility';

import { useColorScheme, useColors } from '@/hooks/useColorScheme';
import { useFloatingBottomInset } from '@/hooks/useFloatingBottomInset';
import { useToastVisible } from '@/hooks/useToastVisible';

import { PRIMARY_ITEM_TYPE_OPTIONS } from '@/components/items/ItemTypeOptions';
import { ItemTypePickerModal } from '@/components/items/ItemTypePickerModal';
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
};

type AddItemFabProps = {
  onSelectType: (type: ItemType) => void;
  testID?: string;
};

/**
 * Floating action button that pops out the common item types, and "More" for the list of all types.
 */
export const AddItemFab: React.FC<AddItemFabProps> = ({ onSelectType, testID }) => {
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
  const [showAllTypes, setShowAllTypes] = useState(false);
  /** The type picked in the list of all types, opened once that list has closed; iOS drops a screen presented while a modal is still closing. */
  const pickedTypeRef = useRef<ItemType | null>(null);
  const [backdropOffset, setBackdropOffset] = useState<{ left: number; top: number } | null>(null);
  const rootRef = useRef<ViewInstance>(null);
  const isOpenRef = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;
  const rowProgress = useRef(Array.from({ length: PRIMARY_ITEM_TYPE_OPTIONS.length + 1 }, () => new Animated.Value(0))).current;

  /**
   * Measure where this component sits in the window so the backdrop can cover the
   * full screen, including the padding of the screen container it is rendered in.
   */
  const measureBackdrop = useCallback((): void => {
    rootRef.current?.measureInWindow((x, y) => {
      setBackdropOffset({ left: -x, top: -y });
    });
  }, []);

  /**
   * Open the menu, unfurling the rows outwards from the button.
   */
  const open = useCallback((): void => {
    isOpenRef.current = true;
    setIsMounted(true);
    HapticsUtility.impact();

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
      }
    });
  }, [progress, rowProgress]);

  /**
   * Let the Android back button dismiss the menu instead of leaving the screen.
   */
  useEffect(() => {
    if (Platform.OS !== 'android' || !isMounted) {
      return;
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isOpenRef.current) {
        return false;
      }
      close();
      return true;
    });

    return () => subscription.remove();
  }, [isMounted, close]);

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
    setShowAllTypes(true);
  }, [close]);

  /**
   * Open the type picked in the list of all types, once.
   */
  const openPickedType = useCallback((): void => {
    const type = pickedTypeRef.current;
    pickedTypeRef.current = null;
    if (type) {
      onSelectType(type);
    }
  }, [onSelectType]);

  /**
   * Close the list of all types and open the picked type; iOS waits for the list to finish closing.
   */
  const pickType = useCallback((type: ItemType): void => {
    pickedTypeRef.current = type;
    setShowAllTypes(false);
    if (Platform.OS !== 'ios') {
      openPickedType();
    }
  }, [openPickedType]);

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
      left: backdropOffset?.left ?? 0,
      position: 'absolute',
      top: backdropOffset?.top ?? 0,
      width: windowWidth,
    },
    scrim: {
      backgroundColor: Platform.OS === 'ios' ? 'transparent' : 'rgba(0, 0, 0, 0.3)',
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
  rows.push({ key: 'more', label: t('common.more'), icon: 'dots-horizontal', testID: 'add-item-type-more', onPress: openAllTypes });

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
      <RobustPressable
        style={styles.pill}
        onPress={row.onPress}
        hitSlop={0}
        testID={row.testID}
      >
        <UiIcon name={row.icon} size={20} color={colors.primary} />
        <ThemedText style={styles.pillText}>{row.label}</ThemedText>
      </RobustPressable>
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
              <ThemedText style={styles.cardRowText}>{row.label}</ThemedText>
              <UiIcon name={row.icon} size={20} color={colors.primary} />
            </RobustPressable>
          </View>
        ))}
      </View>
    </Animated.View>
  );

  return (
    <View
      ref={rootRef}
      style={[StyleSheet.absoluteFill, styles.root]}
      onLayout={measureBackdrop}
      pointerEvents="box-none"
    >
      {isMounted && (
        <>
          <Animated.View style={[styles.backdropBox, styles.scrim, { opacity: progress }]}>
            {Platform.OS === 'ios' && (
              <BlurView
                intensity={18}
                tint={colorScheme === 'dark' ? 'dark' : 'light'}
                style={StyleSheet.absoluteFill}
              />
            )}
          </Animated.View>
          <Pressable
            style={styles.backdropBox}
            onPress={close}
            accessibilityLabel={t('common.close')}
          />

          <Animated.View style={[styles.menu, { transform: [{ translateY: toastOffset }] }]} pointerEvents="box-none">
            {Platform.OS === 'ios' ? renderCard() : renderPills()}
          </Animated.View>
        </>
      )}

      {/*
        * The gesture handler button leaves Android's native touch unclaimed, so a tap would also reach native views below it
        * (the item row menu button). The host claims it; hitSlop stays 0 so the button never reacts outside the host.
        */}
      <Animated.View style={[styles.fabHost, { transform: [{ translateY: toastOffset }] }]} collapsable={false}>
        <RobustPressable style={styles.fab} onPress={handleFabPress} hitSlop={0} testID={testID}>
          {/* The native button routes a tap to the child under the finger; the icon must not take it. */}
          <Animated.View style={{ transform: [{ rotate }] }} pointerEvents="none">
            <MaterialIcons name="add" style={styles.fabIcon} />
          </Animated.View>
        </RobustPressable>
      </Animated.View>

      <ItemTypePickerModal isOpen={showAllTypes} onClose={() => setShowAllTypes(false)} onSelect={pickType} onDismiss={openPickedType} />
    </View>
  );
};
