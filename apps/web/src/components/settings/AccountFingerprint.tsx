import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';

type AccountFingerprintProps = {
  code: string;
  id?: string;
  className?: string;
};

/** How long the copy button shows that the code was copied. */
const COPIED_MS = 2000;

/**
 * The account's own fingerprint; clicking anywhere on it copies it. The fingerprint is not secret, so it is copied without the clipboard
 * clear timer that vault values get.
 */
const AccountFingerprint: React.FC<AccountFingerprintProps> = ({ code, id, className = '' }) => {
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) {
      return undefined;
    }

    const timer = setTimeout(() => setIsCopied(false), COPIED_MS);
    return (): void => clearTimeout(timer);
  }, [isCopied]);

  /**
   * Copy the code to the clipboard.
   */
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      setIsCopied(true);
    } catch {
      // Clipboard access denied: the code stays visible to copy by hand.
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={t('common.copyToClipboard')}
      className={`w-full flex items-center gap-3 rounded-lg pl-4 pr-2 py-2 text-left bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 border border-primary-200 dark:border-primary-800 ${className}`}
    >
      <span id={id} className="flex-1 min-w-0 font-mono text-base font-semibold tracking-wider whitespace-nowrap overflow-x-auto text-gray-900 dark:text-white">{code}</span>
      <span className="inline-flex shrink-0 items-center gap-1.5 px-3 py-1 text-sm font-medium text-primary-700 dark:text-primary-300">
        <Icon name={isCopied ? 'check' : 'duplicate'} className="w-4 h-4" />
        {isCopied && t('common.copiedShort')}
      </span>
    </button>
  );
};

export default AccountFingerprint;
