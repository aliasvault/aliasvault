import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

type InfoNoticeProps = {
  children: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * A tinted box with an info icon in front of its text.
 */
export function InfoNotice({ children, style, testID }: InfoNoticeProps): React.ReactNode {
  const colors = useColors();

  const styles = StyleSheet.create({
    container: {
      alignItems: 'flex-start',
      backgroundColor: colors.primary + '1A',
      borderColor: colors.primary + '4D',
      borderRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 10,
      padding: 12,
    },
    text: {
      color: colors.text,
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
    },
  });

  return (
    <View style={[styles.container, style]} testID={testID}>
      <UiIcon name="information-circle" size={20} color={colors.primary} />
      <ThemedText style={styles.text}>{children}</ThemedText>
    </View>
  );
}
