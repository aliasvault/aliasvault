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

/** One group of four digits, in its own box like the boxes of the fingerprint input. */
const GROUP_CLASS = 'inline-block rounded-md px-2 py-0.5 bg-white dark:bg-white/10';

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
    <button
      type="button"
      onClick={() => void copy()}
      title={t('common.copyToClipboard')}
      className={`inline-flex max-w-full items-center gap-3 rounded-lg pl-3 pr-2 py-2 bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 border border-primary-200 dark:border-primary-800 ${className}`}
    >
      {/* Real spaces between the groups keep the text copyable by hand; on narrow screens it wraps as three groups over two. */}
      <span id={id} className="min-w-0 tabular-nums text-xl font-semibold [word-spacing:0.15em] text-center text-gray-900 dark:text-white">
        {[groups.slice(0, 3), groups.slice(3)].map((half, i) => (
          <React.Fragment key={i}>
            {i > 0 && ' '}
            <span className="inline-block my-0.5">{half.map((group, j) => <React.Fragment key={j}>{j > 0 && ' '}<span className={GROUP_CLASS}>{group}</span></React.Fragment>)}</span>
          </React.Fragment>
        ))}
      </span>
      <span className="shrink-0 p-1 text-primary-900 dark:text-primary-300">
        <Icon name={isCopied ? 'check' : 'duplicate'} className="w-4 h-4" />
      </span>
    </button>
  );
};

export default AccountFingerprint;
