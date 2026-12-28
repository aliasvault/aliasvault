import { PrimaryColors } from '@aliasvault/models/colors';
import { StyleSheet, View } from 'react-native';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';

import { useAuth } from '@/context/AuthContext';

import { ThemedText } from '../themed/ThemedText';

type AvatarProps = {
  size?: number;
};

/**
 * Avatar component that displays the first letter of the username.
 */
export function Avatar({ size = 40 }: AvatarProps): React.ReactNode {
  const colors = useColors();
  const isDark = useColorScheme() === 'dark';
  const { username } = useAuth();

  const styles = StyleSheet.create({
    avatar: {
      alignItems: 'center',
      backgroundColor: isDark ? `${PrimaryColors['900']}80` : `${colors.primary}33`,
      borderRadius: size / 2,
      height: size,
      justifyContent: 'center',
      width: size,
    },
    avatarText: {
      color: isDark ? PrimaryColors['300'] : PrimaryColors['900'],
      fontSize: size * 0.45,
      fontWeight: '600',
      lineHeight: size * 0.6,
    },
  });

  return (
    <View style={styles.avatar}>
      <ThemedText style={styles.avatarText}>
        {username?.[0]?.toUpperCase() ?? '?'}
      </ThemedText>
    </View>
  );
}
