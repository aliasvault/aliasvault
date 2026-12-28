import { accountFingerprintGroups } from '@aliasvault/client/sharing/SharingView';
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

/** The hyphen between two groups: a real character, so text selected by hand reads like the copied fingerprint. */
const SEPARATOR_CLASS = 'mx-1 sm:mx-1.5 text-primary-600';

/**
 * The account's own fingerprint; clicking anywhere on it copies it. The fingerprint is not secret, so it is copied without the clipboard
 * clear timer that vault values get.
 */
const AccountFingerprint: React.FC<AccountFingerprintProps> = ({ code, id, className = '' }) => {
  const { t } = useTranslation();
  const [isCopied, setIsCopied] = useState(false);
  const groups = accountFingerprintGroups(code);

  useEffect(() => {
    if (!isCopied) {
      return undefined;
    }

    const timer = setTimeout(() => setIsCopied(false), COPIED_MS);
    return (): void => clearTimeout(timer);
  }, [isCopied]);

  /**
   * Copy the code as the core formats it, with dashes between the groups for making it more easy to visually read it in e.g. chat apps.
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
    <div className={`inline-flex max-w-full rounded-lg bg-white dark:bg-transparent ${className}`}>
      <button
        type="button"
        onClick={() => void copy()}
        title={t('common.copyToClipboard')}
        className="flex w-full items-center justify-between gap-2 rounded-lg pl-4 pr-3 py-2.5 bg-primary-500/15 border border-primary-500/60 hover:bg-primary-500/25 dark:bg-primary-900/30 dark:border-primary-800 dark:hover:bg-primary-900/50 transition-colors"
      >
        <span id={id} className="whitespace-nowrap tabular-nums text-base sm:text-lg font-semibold text-gray-900 dark:text-white">
          {groups.map((group, index) => <React.Fragment key={index}>{index > 0 && <span className={SEPARATOR_CLASS}>-</span>}{group}</React.Fragment>)}
        </span>
        <span className={`shrink-0 p-1 ${isCopied ? 'text-green-600 dark:text-green-400' : 'text-primary-700 dark:text-primary-300'}`}>
          <Icon name={isCopied ? 'check' : 'duplicate'} className="w-4 h-4" />
        </span>
      </button>
    </div>
  );
};

export default AccountFingerprint;
