import { generateTotpCode, getTotpElapsedPercentage, getTotpRemainingSeconds } from '@aliasvault/client/items/TotpUtility';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { toast } from 'sonner-native';

import { copyToClipboardWithExpiration } from '@/utils/ClipboardUtility';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { LocalPreferencesService } from '@/services/LocalPreferencesService';

import type { TotpCode } from '@aliasvault/models/vault';

/**
 * Formats a TOTP code as "XXX XXX" with a space in the middle for better readability.
 */
const formatTotpCode = (code: string): string => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

type TotpCodeCardProps = {
  totpCode: Pick<TotpCode, 'Name' | 'SecretKey' | 'Algorithm' | 'Digits' | 'Period'>;
  /** Called after the current code was copied to the clipboard. */
  onCopied?: () => void;
};

/**
 * A 2FA code with its name, the current code and the time left; a tap copies the code.
 */
export const TotpCodeCard: React.FC<TotpCodeCardProps> = ({ totpCode, onCopied }) => {
  const colors = useColors();
  const { t } = useTranslation();
  const [currentCode, setCurrentCode] = useState('');
  // Redraws the countdown every second, also while the code itself stays the same.
  const [, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    /**
     * Generate the current code. A failed tick keeps the previous code, so the display does not flicker.
     */
    const refresh = async (): Promise<void> => {
      const value = await generateTotpCode(totpCode.SecretKey, totpCode);
      if (!cancelled) {
        setCurrentCode(previous => value || previous || 'Error');
        setTick(tick => tick + 1);
      }
    };

    refresh();
    const intervalId = setInterval(refresh, 1000);

    return (): void => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [totpCode]);

  /**
   * Copy the current code to the clipboard.
   */
  const copy = async (): Promise<void> => {
    try {
      await copyToClipboardWithExpiration(currentCode, await LocalPreferencesService.getClipboardClearTimeout());
      onCopied?.();

      // Android already shows its own toast on clipboard interactions.
      if (Platform.OS !== 'android') {
        toast.success(t('common.copied'), { duration: 2000 });
      }
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  };

  const styles = StyleSheet.create({
    code: {
      fontSize: 24,
      fontWeight: 'bold',
      letterSpacing: 2,
    },
    codeContainer: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    content: {
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      marginTop: 8,
      padding: 12,
    },
    label: {
      fontSize: 12,
      marginBottom: 4,
    },
    name: {
      flex: 1,
    },
    progressBar: {
      backgroundColor: colors.primary,
      borderRadius: 2,
      height: 4,
      overflow: 'hidden',
      width: 40,
    },
    progressFill: {
      backgroundColor: colors.secondary,
      height: '100%',
    },
    timer: {
      fontSize: 12,
      marginBottom: 4,
    },
    timerContainer: {
      alignItems: 'flex-end',
    },
  });

  return (
    <TouchableOpacity style={styles.content} onPress={copy}>
      <View style={styles.codeContainer}>
        <View style={styles.name}>
          <ThemedText style={styles.label} numberOfLines={1}>{totpCode.Name || t('totp.defaultName')}</ThemedText>
          <ThemedText style={styles.code}>{formatTotpCode(currentCode)}</ThemedText>
        </View>
        <View style={styles.timerContainer}>
          <ThemedText style={styles.timer}>{getTotpRemainingSeconds(totpCode)}s</ThemedText>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: `${getTotpElapsedPercentage(totpCode)}%` }]} />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
};
