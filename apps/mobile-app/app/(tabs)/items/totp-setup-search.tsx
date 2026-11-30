import { scopedKey } from '@aliasvault/client/database/ItemRef';
import { applySearchFilter } from '@aliasvault/client/items/ItemFilters';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Platform, StyleSheet, Text, type ListRenderItem } from 'react-native';

import type { DisplayItem } from '@/utils/DisplayItem';
import { TotpSetupHandoff } from '@/utils/TotpSetupHandoff';

import { useColors } from '@/hooks/useColorScheme';
import { useTotpSetup } from '@/hooks/useTotpSetup';

import { ItemPickerRow } from '@/components/items/ItemPickerRow';
import LoadingOverlay from '@/components/LoadingOverlay';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { SearchField } from '@/components/ui/SearchField';

/**
 * Search the vault for the item a 2FA code is to be added to.
 */
export default function TotpSetupSearchScreen(): React.ReactNode {
  const router = useRouter();
  const colors = useColors();
  const { t } = useTranslation();

  const [code] = useState(() => TotpSetupHandoff.active());
  const { items, isSaving, confirmAddTo } = useTotpSetup(code);
  const [searchQuery, setSearchQuery] = useState('');

  const search = searchQuery.trim();
  const results = useMemo(() => (search ? applySearchFilter(items, search) : items), [items, search]);

  const styles = StyleSheet.create({
    hint: {
      color: colors.textMuted,
      fontSize: 14,
      marginBottom: 8,
    },
    listContent: {
      paddingBottom: 32,
      paddingTop: 16,
    },
    searchField: {
      marginBottom: 16,
    },
  });

  const renderItem: ListRenderItem<DisplayItem> = useCallback(({ item }) => <ItemPickerRow item={item} onPress={confirmAddTo} testID={`totp-setup-item-${item.Id}`} />, [confirmAddTo]);

  if (!code) {
    return null;
  }

  return (
    <ThemedContainer>
      {Platform.OS === 'ios' && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={() => router.back()}>{t('common.back')}</Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      {isSaving && <LoadingOverlay status={t('vault.savingChangesToVault')} />}
      <FlatList
        data={results}
        keyExtractor={item => scopedKey(item.ManifestId, item.Id)}
        renderItem={renderItem}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={<SearchField style={styles.searchField} placeholder={t('items.searchPlaceholder')} value={searchQuery} onChangeText={setSearchQuery} autoFocus testID="totp-setup-search" clearTestID="totp-setup-clear-search" />}
        ListEmptyComponent={<Text style={styles.hint}>{search ? t('items.noMatchingItemsSearch', { search }) : t('items.noItemsFound')}</Text>}
      />
    </ThemedContainer>
  );
}
