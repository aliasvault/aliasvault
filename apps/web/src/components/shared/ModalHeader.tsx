import React from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';

type ModalHeaderProps = {
  title?: React.ReactNode;
  actions?: React.ReactNode;
  onClose?: () => void;
  size?: 'default' | 'large';
};

/**
 * Title row of a modal with the close button.
 */
const ModalHeader: React.FC<ModalHeaderProps> = ({ title, actions, onClose, size = 'default' }) => {
  const { t } = useTranslation();
  const isLarge = size === 'large';

  return (
    <div className="flex items-start justify-between gap-4">
      <h3 className={`min-w-0 font-semibold text-gray-900 dark:text-white break-words ${isLarge ? 'text-xl leading-7' : 'text-lg leading-6'}`}>{title}</h3>
      {(actions || onClose) && (
        <div className={`flex shrink-0 items-center gap-3 ${isLarge ? 'h-7' : ''}`}>
          {actions}
          {onClose && (
            <button type="button" onClick={onClose} aria-label={t('common.close')} className="-m-1 p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-white dark:hover:bg-gray-700">
              <Icon name="x" className="w-5 h-5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default ModalHeader;
