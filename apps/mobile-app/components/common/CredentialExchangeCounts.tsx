import { ITEM_TYPES } from '@aliasvault/client/items/ItemTypeRegistry';
import { MaterialIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';
import { useTranslation } from '@/hooks/useTranslation';

import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

/**
 * What a credential exchange import or export holds.
 */
export type CredentialExchangeCountValues = {
  items: number;
  passkeys: number;
  totpCodes: number;
  /** The items per item type; together they make up `items`. */
  itemTypes: Partial<Record<string, number>>;
};

/**
 * The totals of a credential exchange import or export, with the items per item type behind "Show details".
 */
export function CredentialExchangeCounts({ counts }: { counts: CredentialExchangeCountValues }): React.ReactNode {
  const colors = useColors();
  const { t } = useTranslation();
  const [showDetails, setShowDetails] = useState(false);

  const styles = StyleSheet.create({
    countIcon: {
      marginRight: 10,
    },
    countLabel: {
      color: colors.textMuted,
      flex: 1,
      fontSize: 15,
    },
    countRow: {
      alignItems: 'center',
      flexDirection: 'row',
      paddingVertical: 6,
    },
    countValue: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '600',
    },
    detailRow: {
      paddingLeft: 28,
    },
    toggle: {
      alignItems: 'center',
      flexDirection: 'row',
      paddingVertical: 8,
    },
    toggleText: {
      color: colors.primary,
      fontSize: 14,
      marginLeft: 4,
    },
  });

  const iconProps = { size: 18, color: colors.textMuted, style: styles.countIcon };
  const itemTypeRows = ITEM_TYPES.filter(info => (counts.itemTypes[info.type] ?? 0) > 0);

  /**
   * One count line.
   */
  const countRow = (label: string, value: number, icon: React.ReactNode, isDetail = false): React.ReactNode => (
    <View style={[styles.countRow, isDetail && styles.detailRow]} key={label}>
      {icon}
      <ThemedText style={styles.countLabel}>{label}</ThemedText>
      <ThemedText style={styles.countValue}>{value}</ThemedText>
    </View>
  );

  return (
    <View>
      {countRow(t('items.title'), counts.items, <UiIcon name="archive" {...iconProps} />)}
      {showDetails && itemTypeRows.map(info => countRow(t(info.titleKey), counts.itemTypes[info.type] ?? 0, <UiIcon name={info.icon} {...iconProps} />, true))}
      {countRow(t('common.passkeys'), counts.passkeys, <UiIcon name="user-key-lucide" {...iconProps} />)}
      {countRow(t('common.twoFactorAuthentication'), counts.totpCodes, <MaterialIcons name="access-time" {...iconProps} />)}
      {itemTypeRows.length > 0 && (
        <TouchableOpacity style={styles.toggle} onPress={() => setShowDetails(!showDetails)} testID="credential-exchange-counts-toggle">
          <MaterialIcons name={showDetails ? 'expand-less' : 'expand-more'} size={20} color={colors.primary} />
          <ThemedText style={styles.toggleText}>{showDetails ? t('common.hideDetails') : t('common.showDetails')}</ThemedText>
        </TouchableOpacity>
      )}
    </View>
  );
}
