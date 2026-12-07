import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import type { LoginIdentifierMode } from '@aliasvault/client/items/LoginIdentifierFields';

import { useColors } from '@/hooks/useColorScheme';

type LoginIdentifierSwitcherProps = {
  active: LoginIdentifierMode;
  onSelect: (mode: LoginIdentifierMode) => void;
};

const MODES: { mode: LoginIdentifierMode; labelKey: 'common.username' | 'common.email' | 'common.alias' }[] = [
  { mode: 'username', labelKey: 'common.username' },
  { mode: 'email', labelKey: 'common.email' },
  { mode: 'alias', labelKey: 'common.alias' },
];

/**
 * The "Username / Email / Alias" label row of a new login's identifier field, which picks the field the login is known by.
 */
export const LoginIdentifierSwitcher: React.FC<LoginIdentifierSwitcherProps> = ({ active, onSelect }) => {
  const { t } = useTranslation();
  const colors = useColors();

  const styles = StyleSheet.create({
    button: {
      fontSize: 14,
    },
    buttonActive: {
      color: colors.primary,
      fontWeight: '600',
    },
    buttonInactive: {
      color: colors.textMuted,
      fontWeight: '400',
      opacity: 0.5,
    },
    container: {
      alignItems: 'center',
      flexDirection: 'row',
    },
    separator: {
      color: colors.textMuted,
      fontSize: 14,
      marginHorizontal: 6,
    },
  });

  return (
    <View style={styles.container}>
      {MODES.map(({ mode, labelKey }, index) => (
        <React.Fragment key={mode}>
          {index > 0 && <Text style={styles.separator}>/</Text>}
          <TouchableOpacity onPress={mode === active ? undefined : (): void => onSelect(mode)} disabled={mode === active} testID={`login-identifier-${mode}`}>
            <Text style={[styles.button, mode === active ? styles.buttonActive : styles.buttonInactive]}>{t(labelKey)}</Text>
          </TouchableOpacity>
        </React.Fragment>
      ))}
    </View>
  );
};

export default LoginIdentifierSwitcher;
