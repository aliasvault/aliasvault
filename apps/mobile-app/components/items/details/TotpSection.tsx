import React, { useState, useEffect } from 'react';

import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import type { Item, TotpCode } from '@aliasvault/models/vault';

import { useRecordItemCopy } from '@/hooks/useRecordItemCopy';
import { TotpCodeCard } from '@/components/items/details/TotpCodeCard';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';
import { useDb } from '@/context/DbContext';

type TotpSectionProps = {
  item: Item;
};

/**
 * Totp section component.
 */
export const TotpSection: React.FC<TotpSectionProps> = ({ item }) : React.ReactNode => {
  const [totpCodes, setTotpCodes] = useState<TotpCode[]>([]);
  const dbContext = useDb();
  const { t } = useTranslation();
  const recordItemCopy = useRecordItemCopy();

  useEffect(() => {
    /**
     * Load the totp codes.
     */
    const loadTotpCodes = async () : Promise<void> => {
      if (!dbContext?.sqliteClient) {
        return;
      }

      try {
        const codes = await dbContext.sqliteClient.items.getTotpCodesForItem(item);
        setTotpCodes(codes);
      } catch (error) {
        console.error('Error loading TOTP codes:', error);
      }
    };

    loadTotpCodes();
  }, [item, dbContext?.sqliteClient]);

  if (totpCodes.length === 0) {
    return null;
  }

  const styles = StyleSheet.create({
    container: {
      paddingTop: 16,
    },
  });

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="subtitle">
        {t('common.twoFactorAuthentication')}
      </ThemedText>
      {totpCodes.map(totpCode => <TotpCodeCard key={totpCode.Id} totpCode={totpCode} onCopied={() => recordItemCopy({ Id: item.Id, ManifestId: item.ManifestId })} />)}
    </ThemedView>
  );
};
