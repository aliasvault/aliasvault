import React from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

/**
 * A value inside a sentence, such as a username, set apart from the text around it.
 * Other platform implementations: InlineValue.tsx (web, browser extension).
 */
export function InlineValue({ children }: { children?: React.ReactNode }): React.ReactNode {
  const colors = useColors();
  const styles = StyleSheet.create({
    value: { backgroundColor: colors.text + '14', fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontWeight: '700' },
  });

  return <Text style={styles.value}>{children}</Text>;
}
