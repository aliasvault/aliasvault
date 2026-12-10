import QRCode from 'qrcode';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';
import Modal from '@/components/shared/Modal';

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

  useEffect(() => {
    /**
     * Close on Escape.
     */
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return (): void => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <Modal id="wifi-qr-code-modal" onBackdropClick={onClose} panelClassName="p-5 w-80 max-w-full">
      <div className="flex items-start justify-between gap-4 mb-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white truncate">{networkName}</h3>
        <button type="button" onClick={onClose} className="shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200" title={t('common.close')}>
          <Icon name="x" className="w-5 h-5" />
        </button>
      </div>
      <div className="aspect-square rounded-lg bg-white p-2">
        {qrCodeUrl && <img id="wifi-qr-code" src={qrCodeUrl} alt={t('common.qrCode')} className="w-full h-full" />}
      </div>
      <p className="mt-4 text-sm text-center text-gray-600 dark:text-gray-400">{t('itemTypes.wifi.qrCodeDescription')}</p>
    </Modal>
  );
};

export default WifiQrCodeModal;
