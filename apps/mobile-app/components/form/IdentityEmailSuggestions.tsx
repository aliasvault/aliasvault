import React from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';

type IdentityEmailSuggestionsProps = {
  emails: string[];
  onSelect: (email: string) => void;
};

/**
 * The emails of the user's most used identities as pills under an empty login email field, styled like the extension's name suggestions.
 */
export const IdentityEmailSuggestions: React.FC<IdentityEmailSuggestionsProps> = ({ emails, onSelect }) => {
  const { t } = useTranslation();
  const colors = useColors();

  if (emails.length === 0) {
    return null;
  }

  const styles = StyleSheet.create({
    container: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 4,
      marginTop: 6,
    },
    pill: {
      backgroundColor: colors.accentBackground,
      borderRadius: 12,
      flexShrink: 1,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    pillText: {
      color: colors.textMuted,
      fontSize: 12,
      lineHeight: 16,
    },
  });

  return (
    <View style={styles.container} accessibilityLabel={t('common.suggestions.title')}>
      {emails.map(email => (
        <RobustPressable key={email} onPress={() => onSelect(email)} style={styles.pill} testID="identity-email-suggestion" accessibilityLabel={`${t('common.suggestions.title')}: ${email}`}>
          <ThemedText style={styles.pillText} numberOfLines={1}>{email}</ThemedText>
        </RobustPressable>
      ))}
    </View>
  );
};

export default IdentityEmailSuggestions;
