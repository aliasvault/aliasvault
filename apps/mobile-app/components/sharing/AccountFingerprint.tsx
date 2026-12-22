import { accountFingerprintGroups, sharingText } from '@aliasvault/client/sharing/SharingView';
import { PrimaryColors } from '@aliasvault/models/colors';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { copyToClipboard } from '@/utils/ClipboardUtility';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';

const COPIED_FEEDBACK_MS = 2000;

/**
 * How the fingerprint is shown: `large` on the folder sharing page, `small` with a label above it in the folder's access sheet.
 */
export type AccountFingerprintVariant = 'small' | 'large';

interface IAccountFingerprintProps {
  code: string;
  variant?: AccountFingerprintVariant;
}

/**
 * The account's own fingerprint, with buttons to copy and share it; tapping the fingerprint itself copies it too. The fingerprint is not secret, so it is never cleared from the clipboard.
 */
export const AccountFingerprint: React.FC<IAccountFingerprintProps> = ({ code, variant = 'small' }) => {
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
    button: {
      padding: 8,
    },
    code: {
      color: colors.text,
      fontSize: 17,
      fontVariant: ['tabular-nums'],
      fontWeight: '700',
    },
    codeTouchArea: {
      flex: 1,
    },
    // The same primary tint as the fingerprint in the web app and browser extension, so it stands out on the page.
    field: {
      alignItems: 'center',
      backgroundColor: isDark ? `${PrimaryColors['900']}4D` : PrimaryColors['50'],
      borderColor: isDark ? PrimaryColors['800'] : PrimaryColors['200'],
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      paddingLeft: 14,
      paddingRight: 4,
      paddingVertical: 10,
    },
    label: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 6,
    },
    separator: {
      color: isDark ? PrimaryColors['600'] : PrimaryColors['400'],
    },
    smallCode: {
      fontSize: 15,
    },
    smallField: {
      paddingVertical: 4,
    },
  });

  /** The fingerprint with muted hyphens between its groups, like the copied text; tapping it copies the fingerprint. */
  const codeText = (
    <TouchableOpacity style={styles.codeTouchArea} onPress={() => void copy()} activeOpacity={0.7} accessibilityRole="button" accessibilityHint={t('common.copyToClipboard')}>
      <ThemedText style={[styles.code, isSmall && styles.smallCode]} numberOfLines={1} adjustsFontSizeToFit>
        {groups.map((group, index) => <React.Fragment key={index}>{index > 0 && <Text style={styles.separator}>{'\u2009-\u2009'}</Text>}{group}</React.Fragment>)}
      </ThemedText>
    </TouchableOpacity>
  );

  const field = (
    <View style={[styles.field, isSmall && styles.smallField]}>
      {codeText}
      <TouchableOpacity style={styles.button} onPress={() => void copy()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('common.copyToClipboard')}>
        <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color={copied ? colors.success : colors.primary} />
      </TouchableOpacity>
      <TouchableOpacity style={styles.button} onPress={() => void share()} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={t('common.share')}>
        <Ionicons name="share-outline" size={20} color={colors.primary} />
      </TouchableOpacity>
    </View>
  );

  if (!isSmall) {
    return field;
  }

  return (
    <View>
      <ThemedText style={styles.label}>{sharingText.yourFingerprint}</ThemedText>
      {field}
    </View>
  );
};

export default AccountFingerprint;
