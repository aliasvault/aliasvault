import { scopedKey } from '@aliasvault/client/database/ItemRef';
import { findSimilarItems } from '@aliasvault/client/items/SimilarItems';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { TotpSetupHandoff } from '@/utils/TotpSetupHandoff';

import { useColors } from '@/hooks/useColorScheme';
import { newItemFor, useTotpSetup } from '@/hooks/useTotpSetup';
import { useUrlDomains } from '@/hooks/useUrlDomains';

import { TotpCodeCard } from '@/components/items/details/TotpCodeCard';
import { ItemPickerRow } from '@/components/items/ItemPickerRow';
import LoadingOverlay from '@/components/LoadingOverlay';
import { ThemedButton } from '@/components/themed/ThemedButton';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { SearchField } from '@/components/ui/SearchField';

import type { OtpAuthUri } from '@aliasvault/client/items/OtpAuthUri';

const MAX_SUGGESTIONS = 3;

/**
 * Screen opened by a 2FA setup link (`otpauth://`): add the code to a suggested item, search for another one, or create a new item.
 */
export default function TotpSetupScreen(): React.ReactNode {
  const router = useRouter();
  const colors = useColors();
  const { t } = useTranslation();

  const [code] = useState<OtpAuthUri | null>(() => TotpSetupHandoff.open());
  const { totpCode, items, isSaving, createAsNewItem, confirmAddTo } = useTotpSetup(code);

  // Forget the code when the setup closes.
  useEffect(() => (): void => TotpSetupHandoff.close(), []);

  /**
   * Cancel button handler.
   */
  const cancel = useCallback((): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/items');
    }
  }, [router]);

  // Find similar items to suggest adding this 2FA code to.
  const urlDomains = useUrlDomains(items);
  const suggested = useMemo(() => (code && urlDomains ? findSimilarItems(newItemFor(code), items, url => urlDomains.get(url) ?? null, MAX_SUGGESTIONS) : []), [code, items, urlDomains]);

  const styles = StyleSheet.create({
    codeCard: {
      marginBottom: 24,
      marginTop: -8,
    },
    content: {
      paddingBottom: 32,
    },
    dividerContainer: {
      alignItems: 'center',
      flexDirection: 'row',
      marginBottom: 16,
      marginTop: 8,
    },
    dividerLine: {
      backgroundColor: colors.accentBorder,
      flex: 1,
      height: 1,
    },
    dividerText: {
      color: colors.textMuted,
      fontSize: 14,
      marginHorizontal: 12,
    },
    intro: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: 16,
    },
    searchField: {
      marginBottom: 16,
    },
    sectionTitle: {
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.5,
      marginBottom: 8,
      textTransform: 'uppercase',
    },
  });

  if (!totpCode) {
    return null;
  }

  return (
    <ThemedContainer>
      {Platform.OS === 'ios' && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={cancel}>{t('common.cancel')}</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      {isSaving && <LoadingOverlay status={t('vault.savingChangesToVault')} />}
      <ThemedScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>{t('totp.setup.intro')}</Text>
        <Text style={styles.sectionTitle}>{t('common.twoFactorAuthentication')}</Text>
        <View style={styles.codeCard} testID="totp-setup-code">
          <TotpCodeCard totpCode={totpCode} />
        </View>

        <Text style={styles.sectionTitle}>{t('totp.setup.addToExisting')}</Text>
        <SearchField style={styles.searchField} placeholder={t('items.searchPlaceholder')} onPress={() => router.push('/(tabs)/items/totp-setup-search')} testID="totp-setup-open-search" />
        {suggested.map(item => <ItemPickerRow key={scopedKey(item.ManifestId, item.Id)} item={item} onPress={confirmAddTo} testID={`totp-setup-item-${item.Id}`} />)}

        <View style={styles.dividerContainer}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>{t('common.or')}</Text>
          <View style={styles.dividerLine} />
        </View>

        {/* Most codes belong to an item that is already in the vault, so a new item is the main action only when nothing is suggested. */}
        <ThemedButton title={t('common.createAsNewItem')} variant={suggested.length > 0 ? 'secondary' : 'primary'} onPress={createAsNewItem} disabled={isSaving} testID="totp-setup-create-new" />
      </ThemedScrollView>
    </ThemedContainer>
  );
}
