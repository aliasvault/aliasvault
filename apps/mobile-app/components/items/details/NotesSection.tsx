import { useTranslation } from 'react-i18next';
import { View, Text, StyleSheet, Linking } from 'react-native';

import { splitTextLinks } from '@aliasvault/client/utilities/TextLinks';
import type { Item } from '@aliasvault/models/vault';
import { getFieldValue, FieldKey } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { FIELD_ROW_HEIGHT } from '@/components/form/FormInputCopyToClipboard';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';
import { RobustPressable } from '@/components/ui/RobustPressable';

type NotesSectionProps = {
  item: Item;
};

/**
 * Notes section component.
 */
export const NotesSection: React.FC<NotesSectionProps> = ({ item }) : React.ReactNode => {
  const { t } = useTranslation();
  const colors = useColors();

  const notes = getFieldValue(item, FieldKey.NotesContent);

  if (!notes) {
    return null;
  }

  const parts = splitTextLinks(notes).filter(part => part.href || part.text.trim());

  /**
   * Handle the link press.
   */
  const handleLinkPress = (url: string) : void => {
    Linking.openURL(url);
  };

  const styles = StyleSheet.create({
    link: {
      color: colors.primary,
      fontSize: 16,
      lineHeight: 22,
      textDecorationLine: 'underline',
    },
    notes: {
      color: colors.text,
      fontSize: 16,
      lineHeight: 22,
    },
    notesContainer: {
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      justifyContent: 'center',
      minHeight: FIELD_ROW_HEIGHT,
      padding: 12,
    },
    section: {
      gap: 8,
      paddingTop: 16,
    },
  });

  return (
    <ThemedView style={styles.section}>
      <ThemedText type="subtitle">{t('common.notes')}</ThemedText>
      <View style={styles.notesContainer}>
        {parts.map((part, index) => {
          const href = part.href;
          if (href) {
            return (
              <RobustPressable key={index} onPress={() => handleLinkPress(href)}>
                <Text style={styles.link} selectable={true}>
                  {part.text}
                </Text>
              </RobustPressable>
            );
          }
          return (
            <Text key={index} style={styles.notes} selectable={true}>
              {part.text}
            </Text>
          );
        })}
      </View>
    </ThemedView>
  );
};