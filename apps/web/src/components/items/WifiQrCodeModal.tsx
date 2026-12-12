import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import FormModal from '@/components/shared/FormModal';

type WifiQrCodeModalProps = {
  networkName: string;
  qrCodeText: string;
  onClose: () => void;
};

/**
 * Modal with the QR code that lets a phone camera join a Wi-Fi network.
 */
const WifiQrCodeModal: React.FC<WifiQrCodeModalProps> = ({ networkName, qrCodeText, onClose }) => {
  const { t } = useTranslation();
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrCodeText, { width: 400, margin: 2 })
      .then(url => !cancelled && setQrCodeUrl(url))
      .catch(err => console.error('Failed to generate QR code:', err));
    return (): void => {
      cancelled = true;
    };
  }, [qrCodeText]);

  return (
    <FormModal isOpen id="wifi-qr-code-modal" title={networkName} maxWidth="sm" showCloseButton showDefaultFooter={false} onClose={onClose}>
      <div className="aspect-square rounded-lg bg-white p-2">
        {qrCodeUrl && <img id="wifi-qr-code" src={qrCodeUrl} alt={t('common.qrCode')} className="w-full h-full" />}
      </div>
      <p className="mt-4 text-sm text-center text-gray-600 dark:text-gray-400">{t('itemTypes.wifi.qrCodeDescription')}</p>
    </FormModal>
  );
};

export default WifiQrCodeModal;
