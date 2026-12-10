import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';

import { logFailure } from '@/utils/Diagnostics';

type WifiQrCodeModalProps = {
  isOpen: boolean;
  networkName: string;
  qrCodeText: string;
  onClose: () => void;
};

/**
 * Modal with the QR code that lets a phone camera join a Wi-Fi network.
 */
const WifiQrCodeModal: React.FC<WifiQrCodeModalProps> = ({ isOpen, networkName, qrCodeText, onClose }) => {
  const { t } = useTranslation();
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(qrCodeText, { width: 400, margin: 2 })
      .then(url => !cancelled && setQrCodeUrl(url))
      .catch(err => logFailure('Error generating the Wi-Fi QR code', err));
    return (): void => {
      cancelled = true;
    };
  }, [isOpen, qrCodeText]);

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} title={networkName}>
      <div className="aspect-square rounded-lg bg-white p-2">
        {qrCodeUrl && <img id="wifi-qr-code" src={qrCodeUrl} alt={t('common.qrCode')} className="w-full h-full" />}
      </div>
      <p className="mt-4 text-sm text-center text-gray-600 dark:text-gray-400">{t('itemTypes.wifi.qrCodeDescription')}</p>
    </ModalWrapper>
  );
};

export default WifiQrCodeModal;
