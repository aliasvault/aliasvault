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
  variant?: 'danger' | 'warning' | 'default';
  id?: string;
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
  variant = 'default',
  id
}) => {
  return (
    <ModalWrapper
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="max-w-lg"
      footer={(cancelText || confirmText) && (
        <ModalActions>
          {cancelText && <ModalButton id={id && `${id}-cancel`} variant="secondary" onClick={onClose}>{cancelText}</ModalButton>}
          {confirmText && <ModalButton id={id && `${id}-confirm`} variant={variant === 'danger' ? 'danger' : 'primary'} onClick={onConfirm}>{confirmText}</ModalButton>}
        </ModalActions>
      )}
    >
      <div className="flex gap-3">
        {variant === 'warning' && <Icon name="exclamation" className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" />}
        <p className="text-sm text-gray-500 dark:text-gray-400 whitespace-pre-line">
          {message}
        </p>
      </div>
    </ModalWrapper>
  );
};

export default Modal;
