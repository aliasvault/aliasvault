import { JOIN_FOLDER_STEPS, SHARE_FOLDER_STEPS } from '@aliasvault/client/sharing/SharingView';
import { PrimaryColors } from '@aliasvault/models/colors';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';

import { AccountFingerprint } from '@/components/sharing/AccountFingerprint';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import NativeVaultManager from '@/specs/NativeVaultManager';

/**
 * How folder sharing works, with this account's fingerprint to hand out.
 */
export default function FolderSharingScreen(): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const isDark = useColorScheme() === 'dark';
  const [ownFingerprint, setOwnFingerprint] = useState<string | null>(null);

  useEffect(() => {
    NativeVaultManager.getSigningKeyFingerprint().then(setOwnFingerprint).catch(() => setOwnFingerprint(null));
  }, []);

  const styles = StyleSheet.create({
    card: {
      backgroundColor: colors.accentBackground,
      borderRadius: 10,
      marginTop: 16,
      padding: 16,
    },
    cardTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '600',
      marginBottom: 12,
    },
    fingerprint: {
      marginTop: 16,
    },
    fingerprintDescription: {
      color: colors.textMuted,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 8,
    },
    fingerprintLabel: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
      marginBottom: 8,
    },
    intro: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
    },
    step: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      marginBottom: 10,
    },
    stepNumber: {
      alignItems: 'center',
      backgroundColor: isDark ? `${PrimaryColors['900']}80` : `${colors.primary}33`,
      borderRadius: 11,
      height: 22,
      justifyContent: 'center',
      marginRight: 10,
      width: 22,
    },
    stepNumberText: {
      color: isDark ? PrimaryColors['300'] : PrimaryColors['900'],
      fontSize: 12,
      fontWeight: '600',
      lineHeight: 16,
    },
    stepText: {
      color: colors.text,
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
    },
  });

  /**
   * A titled card with a numbered list of steps.
   */
  const renderSteps = (title: string, steps: readonly string[]): React.ReactNode => (
    <View style={styles.card}>
      <ThemedText style={styles.cardTitle}>{title}</ThemedText>
      {steps.map((step, index) => (
        <View key={step} style={styles.step}>
          <View style={styles.stepNumber}>
            <ThemedText style={styles.stepNumberText}>{index + 1}</ThemedText>
          </View>
          <ThemedText style={styles.stepText}>{step}</ThemedText>
        </View>
      ))}
    </View>
  );

  return (
    <ThemedContainer>
      <ThemedScrollView>
        <ThemedText style={styles.intro}>{t('sharing.folderSharingIntro')}</ThemedText>

        {ownFingerprint && (
          <View style={styles.fingerprint} testID="own-account-fingerprint-card">
            <ThemedText style={styles.fingerprintLabel}>{t('sharing.yourFingerprint')}</ThemedText>
            <AccountFingerprint code={ownFingerprint} variant="large" />
            <ThemedText style={styles.fingerprintDescription}>{t('sharing.yourFingerprintDescription')}</ThemedText>
          </View>
        )}

        {renderSteps(t('sharing.shareFolderStepsTitle'), SHARE_FOLDER_STEPS.map(step => t(step)))}
        {renderSteps(t('sharing.joinFolderStepsTitle'), JOIN_FOLDER_STEPS.map(step => t(step)))}
      </ThemedScrollView>
    </ThemedContainer>
  );
}
