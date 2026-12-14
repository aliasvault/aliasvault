import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Button from '@/components/shared/Button';
import { clipboardCopyService, type ClipboardStatus } from '@/utils/ClipboardCopyService';

/**
 * Thin bar at the top of the page counting down to the clipboard clear, with a manual clear button when the
 * browser refused the automatic clear.
 */
const ClipboardCountdownBar: React.FC = () => {
  const { t } = useTranslation();
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<ClipboardStatus>(clipboardCopyService.getStatus());

  useEffect(() => {
    const unsubscribeProgress = clipboardCopyService.subscribeProgress(setProgress);
    const unsubscribeStatus = clipboardCopyService.subscribeStatus(setStatus);
    return (): void => {
      unsubscribeProgress();
      unsubscribeStatus();
    };
  }, []);

  if (status === 'cleared') {
    return null;
  }

  // Once the countdown ran out without a clear, the bar stays full (pulsing) until the clear goes through.
  const waiting = status === 'pending' || status === 'manual_clear_required' || progress <= 0;
  const animationClass = waiting && status !== 'manual_clear_required' ? 'animate-pulse' : '';

  return (
    <div className="fixed top-0 left-0 right-0 z-50 h-1 bg-gray-200 dark:bg-gray-700">
      <div className={`h-full bg-primary-500 dark:bg-primary-400 transition-all duration-100 ease-linear ${animationClass}`} style={{ width: `${waiting ? 100 : progress * 100}%` }}></div>
      {status === 'manual_clear_required' && (
        <div className="fixed top-2 left-1/2 transform -translate-x-1/2 z-50 p-2 rounded-lg shadow-lg bg-white border border-gray-200 dark:bg-gray-800 dark:border-gray-700">
          <Button onClick={() => void clipboardCopyService.clearNow()}>
            {t('common.clipboardCountdown.clearClipboardButton')}
          </Button>
        </div>
      )}
    </div>
  );
};

export default ClipboardCountdownBar;
