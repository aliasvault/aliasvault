import { accountFingerprintGroups, sharingText } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

/**
 * How the fingerprint is shown.
 */
export type AccountFingerprintVariant = 'pill' | 'small' | 'bar';

type AccountFingerprintProps = {
  code: string;
  id?: string;
  className?: string;
  variant?: AccountFingerprintVariant;
};

/** One group of four digits, in its own box like the boxes of the fingerprint input. */
const GROUP_CLASS = 'inline-block rounded bg-white dark:bg-white/10';

/**
 * The fingerprint's groups, each in its own box. Real spaces between them keep the text copyable by hand; it wraps as three groups over two.
 */
const FingerprintGroups: React.FC<{ code: string; id?: string; isSmall: boolean }> = ({ code, id, isSmall }) => {
  const groups = accountFingerprintGroups(code);
  const groupClass = `${GROUP_CLASS} ${isSmall ? 'px-1' : 'px-1.5 py-0.5'}`;

  return (
    <span id={id} className={`min-w-0 tabular-nums ${isSmall ? 'text-xs' : 'text-sm'} font-semibold [word-spacing:0.15em] text-gray-900 dark:text-white`}>
      {[groups.slice(0, 3), groups.slice(3)].map((half, i) => (
        <React.Fragment key={i}>
          {i > 0 && ' '}
          <span className="inline-block my-0.5">{half.map((group, j) => <React.Fragment key={j}>{j > 0 && ' '}<span className={groupClass}>{group}</span></React.Fragment>)}</span>
        </React.Fragment>
      ))}
    </span>
  );
};

/**
 * The account's own fingerprint in a pill; clicking anywhere on it copies it.
 */
const AccountFingerprint: React.FC<AccountFingerprintProps> = ({ code, id, className = '', variant = 'pill' }) => {
  const isSmall = variant === 'small';
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 2000);
    return (): void => clearTimeout(timer);
  }, [copied]);

  /**
   * Copy the code as the core formats it, with dashes between the groups for making it more easy to visually read it in e.g. chat apps.
   */
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // Clipboard access denied; the fingerprint stays visible to copy by hand.
    }
  };

  if (variant === 'bar') {
    return (
      <button type="button" onClick={() => void copy()} title={t('common.copyToClipboard')} className={`w-full flex items-center gap-2 rounded-lg pl-3 pr-1.5 py-1.5 text-left bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 border border-primary-200 dark:border-primary-800 ${className}`}>
        <span className="flex-1 min-w-0"><FingerprintGroups code={code} id={id} isSmall={false} /></span>
        <span className="inline-flex shrink-0 items-center gap-1 px-1.5 py-1 text-xs font-medium text-primary-600 dark:text-primary-400">
          <Icon name={copied ? 'check' : 'duplicate'} className="w-4 h-4" />
          {copied && t('common.copiedShort')}
        </span>
      </button>
    );
  }

  return (
    <button type="button" onClick={() => void copy()} title={t('common.copyToClipboard')} className={`inline-flex max-w-full flex-col items-start rounded-lg text-left bg-primary-50 hover:bg-primary-100 dark:bg-primary-900/30 dark:hover:bg-primary-900/50 border border-primary-200 dark:border-primary-800 ${isSmall ? 'gap-0.5 pl-2 pr-1 py-1' : 'gap-1 pl-3 pr-1.5 py-2'} ${className}`}>
      <span className="text-xs text-gray-700 dark:text-gray-300">{sharingText.yourFingerprint}</span>
      <span className="flex max-w-full items-center gap-1">
        <FingerprintGroups code={code} id={id} isSmall={isSmall} />
        <span className="inline-flex shrink-0 items-center gap-1 p-1 text-primary-600 dark:text-primary-400">
          <Icon name={copied ? 'check' : 'duplicate'} className={isSmall ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
          {copied && <span className="text-xs">{t('common.copiedShort')}</span>}
        </span>
      </span>
    </button>
  );
};

export default AccountFingerprint;
