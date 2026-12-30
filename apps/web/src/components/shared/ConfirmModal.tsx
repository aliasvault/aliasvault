import React, { useEffect } from 'react';

import Icon from '@/components/shared/Icon';
import Modal from '@/components/shared/Modal';
import ModalActions, { ModalButton } from '@/components/shared/ModalActions';

export type ConfirmVariant = 'default' | 'danger' | 'warning';

type ConfirmModalProps = {
  title: string;
  message: string;
  confirmText: string;
  /** Omit for a dialog that only informs. */
  cancelText?: string;
  variant?: ConfirmVariant;
  onClose: (confirmed: boolean) => void;
};

/**
 * Confirm dialog. A backdrop click or Escape counts as cancel.
 */
const ConfirmModal: React.FC<ConfirmModalProps> = ({ title, message, confirmText, cancelText, variant = 'default', onClose }) => {
  useEffect(() => {
    /**
     * Escape cancels. Caught before it reaches the document, so a modal underneath does not close too.
     */
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return (): void => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const isDanger = variant === 'danger';
  const hasIcon = variant !== 'default';

  return (
    <Modal id="confirm-modal" zIndexClass="z-[1000]" panelClassName="w-full sm:max-w-lg text-left" onBackdropClick={() => onClose(false)}>
      <div className="px-4 pb-4 pt-5 sm:p-6">
        <div className="sm:flex sm:items-start">
          {hasIcon && (
            <div className={`mx-auto flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full sm:mx-0 sm:h-10 sm:w-10 ${isDanger ? 'bg-red-100 dark:bg-red-900/30' : 'bg-amber-100 dark:bg-amber-500/10'}`}>
              <Icon name="exclamation" className={`h-6 w-6 ${isDanger ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`} />
            </div>
          )}
          <div className={`${hasIcon ? 'mt-3 text-center sm:ml-4 sm:mt-0 sm:text-left' : ''} flex-1 min-w-0`}>
            <h3 className="text-lg font-semibold leading-6 text-gray-900 dark:text-white break-words">{title}</h3>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400 whitespace-pre-line">{message}</p>
          </div>
        </div>
        <ModalActions className="mt-5 sm:mt-4">
          {cancelText && <ModalButton id="cancelButton" variant="secondary" onClick={() => onClose(false)}>{cancelText}</ModalButton>}
          <ModalButton id="confirmButton" variant={isDanger ? 'danger' : 'primary'} onClick={() => onClose(true)}>{confirmText}</ModalButton>
        </ModalActions>
      </div>
    </Modal>
  );
};

export default ConfirmModal;
