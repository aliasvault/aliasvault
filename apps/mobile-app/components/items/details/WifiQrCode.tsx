import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';

/** Largest size of the QR code; it shrinks on narrow screens. */
const MAX_QR_SIZE = 300;

/**
 * The QR code that lets a phone camera join a Wi-Fi network, centered with its hint; the content of the Wi-Fi task sheet.
 */
export function WifiQrCode({ qrCodeText }: { qrCodeText: string }): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const { width: windowWidth } = useWindowDimensions();
  const qrSize = Math.min(windowWidth - 96, MAX_QR_SIZE);

  return (
    <View style={styles.body}>
      <View style={[styles.tile, { height: qrSize + 32, width: qrSize + 32 }]}>
        <QRCode value={qrCodeText} size={qrSize} backgroundColor="white" color="black" />
      </View>
      <ThemedText style={[styles.description, { color: colors.textMuted }]}>{t('itemTypes.wifi.qrCodeDescription')}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingBottom: 48,
  },
  description: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 20,
    maxWidth: 320,
    textAlign: 'center',
  },
  tile: {
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 16,
    justifyContent: 'center',
  },
});
