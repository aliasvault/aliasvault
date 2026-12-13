import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/components/shared/Icon';
import Modal from '@/components/shared/Modal';
import ModalActions, { ModalButton } from '@/components/shared/ModalActions';
import ModalHeader from '@/components/shared/ModalHeader';

type FormModalProps = {
  isOpen: boolean;
  id?: string;
  title?: string;
  headerActions?: React.ReactNode;
  icon?: React.ReactNode;
  iconBackgroundClass?: string;
  children?: React.ReactNode;
  footerContent?: React.ReactNode;
  showDefaultFooter?: boolean;
  confirmText?: string;
  cancelText?: string;
  confirmDisabled?: boolean;
  confirmVariant?: 'primary' | 'danger';
  isLoading?: boolean;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  submitOnEnter?: boolean;
  showCloseButton?: boolean;
  /** Draws the modal on a gray background, for content in cards such as grouped lists. */
  grouped?: boolean;
  scrollable?: boolean;
  onClose: () => void;
  onConfirm?: () => void;
};

/**
 * The max width class of the modal panel.
 * @param maxWidth - the size
 */
const getMaxWidthClass = (maxWidth: FormModalProps['maxWidth']): string => {
  switch (maxWidth) {
    case 'sm': return 'sm:max-w-sm';
    case 'md': return 'sm:max-w-md';
    case 'xl': return 'sm:max-w-xl';
    case '2xl': return 'sm:max-w-2xl';
    default: return 'sm:max-w-lg';
  }
};

/**
 * Generic modal for forms and content.
 */
const FormModal: React.FC<FormModalProps> = ({
  isOpen, id, title = '', headerActions, icon, iconBackgroundClass = 'bg-primary-100 dark:bg-primary-900/30', children, footerContent, showDefaultFooter = true,
  confirmText, cancelText, confirmDisabled = false, confirmVariant = 'primary', isLoading = false, maxWidth = 'lg',
  closeOnOverlayClick = true, closeOnEscape = true, submitOnEnter = true, showCloseButton = false, grouped = false, scrollable = false, onClose, onConfirm,
}) => {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus the panel for keyboard handling, unless a field inside it already took focus via autoFocus.
  useEffect(() => {
    if (isOpen && !panelRef.current?.contains(document.activeElement)) {
      panelRef.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  /**
   * Escape closes, Enter confirms.
   */
  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape' && closeOnEscape) {
      onClose();
    } else if (e.key === 'Enter' && submitOnEnter && !confirmDisabled && !isLoading && onConfirm) {
      onConfirm();
    }
  };

  const header = (title || showCloseButton || headerActions) && <ModalHeader title={title} actions={headerActions} onClose={showCloseButton ? onClose : undefined} />;

  const footer = footerContent || (showDefaultFooter && (
    <>
      <ModalButton variant="secondary" onClick={onClose}>
        {cancelText ?? t('common.cancel')}
      </ModalButton>
      <ModalButton variant={confirmVariant} onClick={onConfirm} disabled={isLoading || confirmDisabled}>
        {isLoading && <Icon name="spinner" className="animate-spin -ml-1 h-4 w-4 text-white" />}
        {confirmText ?? t('common.confirm')}
      </ModalButton>
    </>
  ));

  return (
    <Modal id={id} panelRef={panelRef} tabIndex={0} onKeyDown={handleKeyDown} onBackdropClick={closeOnOverlayClick ? onClose : undefined} panelClassName={`w-full overflow-hidden text-left outline-none ${getMaxWidthClass(maxWidth)}`}>
      {scrollable ? (
        <div className={`flex flex-col max-h-[90vh] ${grouped ? 'bg-gray-50 dark:bg-gray-900' : ''}`}>
          {header && <div className="px-4 pt-5 sm:px-6 sm:pt-6">{header}</div>}
          <div className={`flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 ${header ? 'pt-4' : 'pt-5 sm:pt-6'} ${footer ? 'pb-5 sm:pb-4' : 'pb-4 sm:pb-6'}`}>
            {children}
          </div>
          {footer && <ModalActions className="px-4 pb-4 sm:px-6 sm:pb-6">{footer}</ModalActions>}
        </div>
      ) : (
        <div className={`px-4 pb-4 pt-5 sm:p-6 ${grouped ? 'bg-gray-50 dark:bg-gray-900' : ''}`}>
          <div className="sm:flex sm:items-start">
            {icon && (
              <div className={`mx-auto flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full ${iconBackgroundClass} sm:mx-0 sm:h-10 sm:w-10`}>
                {icon}
              </div>
            )}
            <div className={`${icon ? 'mt-3 text-center sm:ml-4 sm:mt-0 sm:text-left' : ''} flex-1 min-w-0`}>
              {header}
              <div className={title ? 'mt-4' : ''}>
                {children}
              </div>
            </div>
          </div>
          {footer && <ModalActions className="mt-5 sm:mt-4">{footer}</ModalActions>}
        </div>
      )}
    </Modal>
  );
};

export default FormModal;
