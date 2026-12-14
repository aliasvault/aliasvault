import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { getWifiQrCodeText } from '@aliasvault/client/items/WifiQrCode';
import { FieldKey, getFieldValue, type Item } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { useDb } from '@/context/DbContext';

const isIos = Platform.OS === 'ios';

/** Largest size of the QR code; it shrinks on narrow screens. */
const MAX_QR_SIZE = 300;

/**
 * The QR code that lets a phone camera join the Wi-Fi network of an item, so the rest of the item stays hidden while someone scans it:
 * a full height sheet on iOS, a full screen page on Android. The item is loaded here, so the password never travels in the route params.
 */
export function WifiQrCodeSheet(): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const dbContext = useDb();
  const { id, manifestId } = useLocalSearchParams<{ manifestId: string; id: string }>();
  const [item, setItem] = useState<Item | null>(null);
  const navigation = useNavigation();
  const { width: windowWidth } = useWindowDimensions();
  const qrSize = Math.min(windowWidth - 96, MAX_QR_SIZE);
  const networkName = item ? getFieldValue(item, FieldKey.WifiSsid) ?? '' : '';

  useEffect(() => {
    if (!dbContext.dbAvailable) {
      return;
    }
    dbContext.sqliteClient!.items.getById({ Id: id, ManifestId: manifestId }).then(setItem).catch((err) => console.error('Error loading item:', err));
  }, [id, manifestId, dbContext.dbAvailable, dbContext.sqliteClient]);

  // Android shows the network name in the page header; iOS draws its own sheet header below.
  useEffect(() => {
    if (!isIos && networkName) {
      navigation.setOptions({ title: networkName });
    }
  }, [navigation, networkName]);

  const qrCodeText = item ? getWifiQrCodeText(item) : null;

  const styles = StyleSheet.create({
    closeButton: {
      alignItems: 'center',
      backgroundColor: colors.textMuted + '1F',
      borderRadius: 15,
      height: 30,
      justifyContent: 'center',
      position: 'absolute',
      right: 0,
      width: 30,
    },
    body: {
      alignItems: 'center',
      flex: 1,
      justifyContent: 'center',
      paddingBottom: 48,
    },
    container: {
      backgroundColor: isIos ? colors.modalSurface : colors.background,
      flex: 1,
      paddingHorizontal: 16,
    },
    description: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      marginTop: 20,
      maxWidth: 320,
      textAlign: 'center',
    },
    header: {
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 20,
      marginTop: 20,
      minHeight: 30,
    },
    headerTitle: {
      color: colors.text,
      fontSize: 17,
      fontWeight: '600',
      paddingHorizontal: 40,
      textAlign: 'center',
    },
    qrCodeTile: {
      alignItems: 'center',
      backgroundColor: 'white',
      borderRadius: 16,
      height: qrSize + 32,
      justifyContent: 'center',
      width: qrSize + 32,
    },
  });

  return (
    <View style={styles.container} testID="wifi-qr-code-sheet">
      {isIos && (
        <View style={styles.header}>
          <ThemedText style={styles.headerTitle} numberOfLines={1}>{networkName}</ThemedText>
          <Pressable style={styles.closeButton} onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('common.close')}>
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      )}
      <View style={styles.body}>
        <View style={styles.qrCodeTile}>
          {qrCodeText && <QRCode value={qrCodeText} size={qrSize} backgroundColor="white" color="black" />}
        </View>
        <ThemedText style={styles.description}>{t('itemTypes.wifi.qrCodeDescription')}</ThemedText>
      </View>
    </View>
  );
}
