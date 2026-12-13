import React from 'react';

import ModalActions, { ModalButton } from '@/entrypoints/popup/components/Dialogs/ModalActions';
import ModalWrapper from '@/entrypoints/popup/components/Dialogs/ModalWrapper';
import Icon from '@/entrypoints/popup/components/Icons/Icon';

interface IModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'default';
}

/**
 * A reusable modal component for confirmations and alerts.
 * Built on top of ModalWrapper for consistent behavior.
 */
const Modal: React.FC<IModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = '',
  cancelText = '',
  variant = 'default'
}) => {
  return (
    <ModalWrapper
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-lg"
      bodyClassName="px-4 pb-4 pt-5"
    >
      {/* Content */}
      <div className="sm:flex sm:items-start">
        {variant === 'danger' && (
          <div className="mx-auto flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-900 sm:mx-0 sm:h-10 sm:w-10">
            <Icon name="exclamation" className="h-6 w-6 text-red-600 dark:text-red-200" />
          </div>
        )}
        <div className="mt-3 text-center sm:ml-4 sm:mt-0 sm:text-left">
          <h3 className="text-lg font-semibold leading-6 text-gray-900 dark:text-white">
            {title}
          </h3>
          <div className="mt-2">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {message}
            </p>
          </div>
        </div>
      </div>

      <ModalActions className="mt-5">
        {cancelText && <ModalButton variant="secondary" onClick={onClose}>{cancelText}</ModalButton>}
        {confirmText && <ModalButton variant={variant === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>{confirmText}</ModalButton>}
      </ModalActions>
    </ModalWrapper>
  );
};

export default Modal;
