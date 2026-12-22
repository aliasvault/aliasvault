import { accountFingerprintGroups, sharingText } from '@aliasvault/client/sharing/SharingView';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, TouchableOpacity, View } from 'react-native';

import { copyToClipboard } from '@/utils/ClipboardUtility';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';

const COPIED_FEEDBACK_MS = 2000;

/**
 * How the fingerprint is shown.
 */
export type AccountFingerprintVariant = 'pill' | 'small' | 'bar';

interface IAccountFingerprintProps {
  code: string;
  variant?: AccountFingerprintVariant;
}

/**
 * The account's own fingerprint, with buttons to copy and share it; tapping the fingerprint itself copies it too. The fingerprint is not secret, so it is never cleared from the clipboard.
 */
export const AccountFingerprint: React.FC<IAccountFingerprintProps> = ({ code, variant = 'pill' }) => {
  const isSmall = variant === 'small';
  const { t } = useTranslation();
  const colors = useColors();
  const isDark = useColorScheme() === 'dark';
  const [copied, setCopied] = useState(false);
  const groups = accountFingerprintGroups(code);

  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    return (): void => clearTimeout(timer);
  }, [copied]);

  /**
   * Copy the code as the core formats it, with dashes between the groups for making it more easy to visually read it in e.g. chat apps.
   */
  const copy = async (): Promise<void> => {
    try {
      await copyToClipboard(code);
      setCopied(true);
    } catch (error) {
      console.error('Failed to copy the fingerprint:', error);
    }
  };

  /**
   * Open the share sheet with the code, dashed like the copied one.
   */
  const share = async (): Promise<void> => {
    try {
      await Share.share({ message: code });
    } catch (error) {
      console.error('Failed to share the fingerprint:', error);
    }
  };

  const styles = StyleSheet.create({
    actionButton: {
      alignItems: 'center',
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    actionRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 8,
    },
    actionText: {
      color: colors.primary,
      fontSize: 14,
      fontWeight: '500',
    },
    bar: {
      alignItems: 'center',
      backgroundColor: colors.accentBackground,
      borderColor: colors.primary,
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 10,
      paddingLeft: 14,
      paddingRight: 4,
      paddingVertical: 4,
    },
    barButton: {
      padding: 8,
    },
    barCode: {
      flex: 1,
      flexDirection: 'row',
      gap: 4,
    },
    barGroup: {
      flex: 1,
    },
    group: {
      alignItems: 'center',
      backgroundColor: isDark ? colors.elevatedBackground : colors.background,
      borderRadius: 4,
      paddingHorizontal: 5,
      paddingVertical: 1,
    },
    groupHalf: {
      flexDirection: 'row',
      gap: 4,
    },
    groupText: {
      color: colors.text,
      fontSize: 16,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
    },
    groups: {
      flexDirection: 'row',
      flexShrink: 1,
      flexWrap: 'wrap',
      gap: 4,
    },
    pill: {
      alignItems: 'flex-start',
      alignSelf: 'flex-start',
      backgroundColor: colors.accentBackground,
      borderColor: colors.primary,
      borderRadius: 10,
      borderWidth: 1,
      gap: 6,
      maxWidth: '100%',
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    pillLabel: {
      color: colors.textMuted,
      fontSize: 13,
    },
    pillRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 6,
      maxWidth: '100%',
    },
    smallCode: {
      fontSize: 14,
    },
    smallLabel: {
      fontSize: 12,
    },
    smallPill: {
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
  });

  if (variant === 'bar') {
    return (
      <View style={styles.bar}>
        <TouchableOpacity style={styles.barCode} onPress={() => void copy()} activeOpacity={0.7} accessibilityRole="button" accessibilityHint={t('common.copyToClipboard')}>
          {groups.map((group, index) => (
            <View key={index} style={[styles.group, styles.barGroup]}>
              <ThemedText style={styles.groupText} numberOfLines={1} adjustsFontSizeToFit>{group}</ThemedText>
            </View>
          ))}
        </TouchableOpacity>
        <TouchableOpacity style={styles.barButton} onPress={() => void copy()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('common.copyToClipboard')}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.barButton} onPress={() => void share()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('common.share')}>
          <Ionicons name="share-outline" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View>
      <TouchableOpacity style={[styles.pill, isSmall && styles.smallPill]} onPress={() => void copy()} activeOpacity={0.7} accessibilityRole="button" accessibilityHint={t('common.copyToClipboard')}>
        <ThemedText style={[styles.pillLabel, isSmall && styles.smallLabel]}>{sharingText.yourFingerprint}</ThemedText>
        <View style={styles.pillRow}>
          {/* Wraps as three groups over two when the pill gets narrow. */}
          <View style={styles.groups}>
            {[groups.slice(0, 3), groups.slice(3)].map((half, i) => (
              <View key={i} style={styles.groupHalf}>
                {half.map((group, j) => <View key={j} style={styles.group}><ThemedText style={[styles.groupText, isSmall && styles.smallCode]}>{group}</ThemedText></View>)}
              </View>
            ))}
          </View>
          {isSmall && <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={colors.primary} />}
        </View>
      </TouchableOpacity>
      {!isSmall && (
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.actionButton} onPress={() => void copy()} activeOpacity={0.7} accessibilityRole="button">
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={colors.primary} />
            <ThemedText style={styles.actionText}>{copied ? t('common.copiedShort') : t('common.copyToClipboard')}</ThemedText>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionButton} onPress={() => void share()} activeOpacity={0.7} accessibilityRole="button">
            <Ionicons name="share-outline" size={16} color={colors.primary} />
            <ThemedText style={styles.actionText}>{t('common.share')}</ThemedText>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

export default AccountFingerprint;
