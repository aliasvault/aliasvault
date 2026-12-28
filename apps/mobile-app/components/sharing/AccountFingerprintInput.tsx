import { accountFingerprintGroups, activeAccountFingerprintGroup, enterAccountFingerprint } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, StyleSheet, Text, TextInput, View, type ReturnKeyTypeOptions, type StyleProp, type ViewStyle } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { taskSheetRaisedColor } from '@/components/common/TaskSheet';

interface IAccountFingerprintInputProps {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  editable?: boolean;
  returnKeyType?: ReturnKeyTypeOptions;
  onSubmitEditing?: () => void;
}

/**
 * The blinking text cursor drawn in the active box, as the real input is invisible.
 */
const Caret: React.FC<{ style: StyleProp<ViewStyle> }> = ({ style }) => {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const blink = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0, duration: 0, delay: 500, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 0, delay: 500, useNativeDriver: true }),
    ]));
    blink.start();
    return (): void => blink.stop();
  }, [opacity]);

  return <Animated.View style={[style, { opacity }]} />;
};

/**
 * An account fingerprint input shown as five boxes of four digits. One invisible text input over the boxes takes the
 * typing, so backspace and paste work as in any text field; its caret stays at the end, wherever the boxes are tapped.
 */
export const AccountFingerprintInput: React.FC<IAccountFingerprintInputProps> = ({ value, onChange, autoFocus = false, editable = true, returnKeyType, onSubmitEditing }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [isFocused, setIsFocused] = useState(false);
  const groups = accountFingerprintGroups(value);
  const activeGroup = activeAccountFingerprintGroup(groups);

  const styles = StyleSheet.create({
    activeBox: {
      borderColor: colors.primary,
    },
    box: {
      alignItems: 'center',
      backgroundColor: taskSheetRaisedColor(colors),
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1.5,
      flex: 1,
      flexDirection: 'row',
      height: 48,
      justifyContent: 'center',
    },
    boxText: {
      color: colors.text,
      fontSize: 17,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
      letterSpacing: 1,
    },
    caret: {
      backgroundColor: colors.text,
      height: 22,
      marginLeft: 2,
      width: 2,
    },
    container: {
      marginTop: 12,
    },
    input: {
      ...StyleSheet.absoluteFill,
      color: 'transparent',
      fontSize: 1,
      opacity: 0.02,
    },
    row: {
      flexDirection: 'row',
      gap: 8,
    },
  });

  return (
    <View style={styles.container}>
      <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {groups.map((group, index) => (
          <View key={index} style={[styles.box, isFocused && index === activeGroup && styles.activeBox]}>
            <Text style={styles.boxText}>{group}</Text>
            {/* Keyed on the value, so the cursor restarts its blink on every keystroke. */}
            {isFocused && index === activeGroup && <Caret key={value} style={styles.caret} />}
          </View>
        ))}
      </View>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={text => onChange(enterAccountFingerprint(value, text))}
        selection={{ start: value.length, end: value.length }}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        accessibilityLabel={t('sharing.yourFingerprint')}
        keyboardType="number-pad"
        caretHidden
        autoCorrect={false}
        autoComplete="off"
        textContentType="none"
        importantForAutofill="no"
        autoFocus={autoFocus}
        editable={editable}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
      />
    </View>
  );
};

export default AccountFingerprintInput;
