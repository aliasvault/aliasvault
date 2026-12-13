import React from 'react';
import { useTranslation } from 'react-i18next';

import FormLabel from '@/components/shared/FormLabel';
import Icon from '@/components/shared/Icon';
import { useClipboardCopy } from '@/hooks/useClipboardCopy';

import type { ItemRef } from '@aliasvault/client/database/ItemRef';

type CopyPasteFormRowProps = {
  id: string;
  label?: string | null;
  value: string;
  openUrl?: string | null;
  item?: ItemRef;
};

/**
 * Read-only value that copies to the clipboard on click.
 */
const CopyPasteFormRow: React.FC<CopyPasteFormRowProps> = ({ id, label = null, value, openUrl = null, item }) => {
  const { t } = useTranslation();
  const { copied, copyToClipboard } = useClipboardCopy(id, item);

  return (
    <>
      {label !== null && label !== '' && (
        <FormLabel htmlFor={id}>{label}</FormLabel>
      )}
      <div className="relative flex-grow">
        <input type="text" autoComplete="off" id={id} className={`outline-0 shadow-sm bg-gray-50 border ${copied ? 'border-green-500 border-2' : 'border-gray-300'} text-gray-900 sm:text-sm rounded-lg block w-full p-2.5 ${openUrl ? 'pr-16' : 'pr-10'} dark:bg-gray-700 ${copied ? 'dark:border-green-500' : 'dark:border-gray-600'} dark:placeholder-gray-500 dark:text-white`} value={value} onClick={() => void copyToClipboard(value)} readOnly />
        <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center gap-2 pr-3">
          {copied && (
            <span className="text-green-500 dark:text-green-400">
              <Icon name="clipboard" className="w-5 h-5" />
            </span>
          )}
          {openUrl && (
            <a href={openUrl} target="_blank" rel="noopener noreferrer" className="pointer-events-auto text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white" title={t('common.open')} aria-label={t('common.open')}>
              <Icon name="external-link" className="w-5 h-5" />
            </a>
          )}
        </span>
      </div>
    </>
  );
};

export default CopyPasteFormRow;
