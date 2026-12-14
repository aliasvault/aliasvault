import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { FIELD_SECTIONS } from '@aliasvault/client/items/FieldSections';
import { getWifiQrCodeText } from '@aliasvault/client/items/WifiQrCode';
import type { Item, ItemField, Passkey } from '@aliasvault/models/vault';
import { FieldCategories, FieldKey, getFieldValue, groupFieldsByCategory } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet } from '@/components/common/TaskSheet';
import FieldBlock from '@/components/items/details/FieldBlock';
import { WifiQrCode } from '@/components/items/details/WifiQrCode';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedView } from '@/components/themed/ThemedView';
import { UiIcon } from '@/components/ui/UiIcon';
import { useDb } from '@/context/DbContext';

type FieldSectionDetailsProps = {
  item: Item;
};

/** Sections with a component of their own on the item screen (AliasDetails). */
const OWN_COMPONENT_SECTIONS: string[] = [FieldCategories.Alias];

/**
 * Whether a field has a non-empty value.
 */
const hasValue = (field: ItemField): boolean => (Array.isArray(field.Value) ? field.Value : [field.Value]).some(value => value?.trim());

/**
 * One block per field section that has values; the login block also shows the item's passkeys.
 */
export const FieldSectionDetails: React.FC<FieldSectionDetailsProps> = ({ item }): React.ReactNode => {
  const { t } = useTranslation();
  const colors = useColors();
  const dbContext = useDb();
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const [showWifiQrCode, setShowWifiQrCode] = useState(false);

  useEffect(() => {
    const sqliteClient = dbContext?.sqliteClient;
    if (!item.HasPasskey || !sqliteClient) {
      setPasskeys([]);
      return;
    }

    /**
     * Load the passkeys of this item.
     */
    const loadPasskeys = async (): Promise<void> => {
      try {
        setPasskeys(await sqliteClient.passkeys.getByItemId(item));
      } catch (error) {
        console.error('Error loading passkeys:', error);
      }
    };

    loadPasskeys();
  }, [item, dbContext?.sqliteClient]);

  const groupedFields = groupFieldsByCategory(item);
  const wifiQrCodeText = getWifiQrCodeText(item);

  const passkeyStyles = StyleSheet.create({
    container: {
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      marginTop: 8,
      padding: 12,
    },
    contentRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
    },
    helpText: {
      color: colors.textMuted,
      fontSize: 11,
      marginTop: 4,
    },
    icon: {
      marginRight: 8,
      marginTop: 2,
    },
    infoContainer: {
      flex: 1,
    },
    label: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
      marginBottom: 4,
    },
    metadataLabel: {
      color: colors.textMuted,
      fontSize: 12,
    },
    metadataRow: {
      marginBottom: 4,
    },
    metadataValue: {
      color: colors.text,
      fontSize: 12,
    },
  });

  return FIELD_SECTIONS.filter(section => !OWN_COMPONENT_SECTIONS.includes(section.category)).map(section => {
    const fields = (groupedFields[section.category] ?? []).filter(hasValue);
    const sectionPasskeys = section.category === FieldCategories.Login ? passkeys : [];
    if (fields.length === 0 && sectionPasskeys.length === 0) {
      return null;
    }

    return (
      <ThemedView key={section.category} style={styles.section}>
        <View style={styles.header}>
          <ThemedText type="subtitle">{t(section.titleKey)}</ThemedText>
          {section.category === FieldCategories.Wifi && wifiQrCodeText && (
            <TouchableOpacity testID="show-wifi-qr-code" onPress={() => setShowWifiQrCode(true)} style={[styles.qrCodeButton, { backgroundColor: colors.accentBackground }]}>
              <UiIcon name="qrcode" size={16} color={colors.textMuted} />
              <ThemedText style={[styles.qrCodeButtonText, { color: colors.textMuted }]}>{t('common.qrCode')}</ThemedText>
            </TouchableOpacity>
          )}
        </View>
        {section.category === FieldCategories.Wifi && wifiQrCodeText && (
          <TaskSheet isOpen={showWifiQrCode} onClose={() => setShowWifiQrCode(false)} title={getFieldValue(item, FieldKey.WifiSsid) ?? ''} testID="wifi-qr-code-sheet">
            <WifiQrCode qrCodeText={wifiQrCodeText} />
          </TaskSheet>
        )}
        {fields.map(field => <FieldBlock key={field.FieldKey} field={field} item={item} />)}
        {sectionPasskeys.map(passkey => (
          <View key={passkey.Id} style={passkeyStyles.container}>
            <View style={passkeyStyles.contentRow}>
              <UiIcon name="user-key-lucide" size={20} color={colors.textMuted} style={passkeyStyles.icon} />
              <View style={passkeyStyles.infoContainer}>
                <ThemedText style={passkeyStyles.label}>{t('passkeys.passkey')}</ThemedText>
                {!!passkey.RpId.trim() && (
                  <ThemedText style={passkeyStyles.metadataRow}>
                    <ThemedText style={passkeyStyles.metadataLabel}>{t('passkeys.site')}: </ThemedText>
                    <ThemedText style={passkeyStyles.metadataValue}>{passkey.RpId}</ThemedText>
                  </ThemedText>
                )}
                <ThemedText style={passkeyStyles.helpText}>{t('passkeys.helpText')}</ThemedText>
              </View>
            </View>
          </View>
        ))}
      </ThemedView>
    );
  });
};

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  qrCodeButton: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  qrCodeButtonText: {
    fontSize: 14,
    fontWeight: '500',
  },
  section: {
    gap: 8,
    paddingTop: 16,
  },
});
