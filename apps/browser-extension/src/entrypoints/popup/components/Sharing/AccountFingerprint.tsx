import { accountFingerprintGroups, sharingText } from '@aliasvault/client/sharing/SharingView';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

/**
 * How the fingerprint is shown: `large` on the folder sharing page, `small` with a label above it in the narrower sharing dialogs.
 */
export type AccountFingerprintVariant = 'small' | 'large';

type AccountFingerprintProps = {
  code: string;
  id?: string;
  className?: string;
  variant?: AccountFingerprintVariant;
};

/** The hyphen between two groups: a real character, so text selected by hand reads like the copied fingerprint. */
const SEPARATOR_CLASS = 'mx-0.5 text-primary-400 dark:text-primary-600';

/** The largest text that fits each variant in the 350px popup; `small` has to fit the invite wizard's padded box. */
const TEXT_SIZE_CLASS: Record<AccountFingerprintVariant, string> = { small: 'text-[15px]', large: 'text-[17px]' };

/**
 * The account's own fingerprint in a field; clicking anywhere on it copies it.
 */
const AccountFingerprint: React.FC<AccountFingerprintProps> = ({ code, id, className = '', variant = 'small' }) => {
  const isSmall = variant === 'small';
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const groups = accountFingerprintGroups(code);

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

  const field = (
    <button type="button" onClick={() => void copy()} title={t('common.copyToClipboard')} className={`inline-flex max-w-full items-center gap-1.5 rounded-lg bg-primary-50 border border-primary-200 hover:bg-primary-100 dark:bg-primary-900/30 dark:border-primary-800 dark:hover:bg-primary-900/50 transition-colors pl-3 pr-2 ${isSmall ? 'py-1.5' : 'py-2'}`}>
      <span id={id} className={`whitespace-nowrap tabular-nums font-semibold text-gray-900 dark:text-white ${TEXT_SIZE_CLASS[variant]}`}>
        {groups.map((group, index) => <React.Fragment key={index}>{index > 0 && <span className={SEPARATOR_CLASS}>-</span>}{group}</React.Fragment>)}
      </span>
      <span className={`shrink-0 p-0.5 ${copied ? 'text-green-600 dark:text-green-400' : 'text-primary-700 dark:text-primary-300'}`}>
        <Icon name={copied ? 'check' : 'duplicate'} className="w-4 h-4" />
      </span>
    </button>
  );

  return (
    <div className={className}>
      {isSmall && <p className="mb-1 text-xs text-gray-700 dark:text-gray-300">{sharingText.yourFingerprint}</p>}
      {field}
    </div>
  );
};

export default AccountFingerprint;
