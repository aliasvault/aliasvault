import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useColors } from '@/hooks/useColorScheme';

import { ModalWrapper } from '@/components/common/ModalWrapper';
import { ThemedText } from '@/components/themed/ThemedText';

type WifiQrCodeModalProps = {
  isOpen: boolean;
  networkName: string;
  qrCodeText: string;
  onClose: () => void;
};

/**
 * Modal with the QR code that lets a phone camera join a Wi-Fi network.
 */
export const WifiQrCodeModal: React.FC<WifiQrCodeModalProps> = ({ isOpen, networkName, qrCodeText, onClose }): React.ReactNode => {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} title={networkName} showCloseButton closeOnBackdropPress>
      <View style={styles.qrCodeContainer}>
        <QRCode value={qrCodeText} size={220} backgroundColor="white" color="black" />
      </View>
      <ThemedText style={[styles.description, { color: colors.textMuted }]}>{t('itemTypes.wifi.qrCodeDescription')}</ThemedText>
    </ModalWrapper>
  );
};

const styles = StyleSheet.create({
  description: {
    fontSize: 14,
    marginTop: 16,
    textAlign: 'center',
  },
  qrCodeContainer: {
    alignSelf: 'center',
    backgroundColor: 'white',
    borderRadius: 8,
    marginTop: 20,
    padding: 12,
  },
});
