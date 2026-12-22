import React, { useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

type ModalWrapperProps = {
  isOpen: boolean;
  onClose: () => void;
  /** Modal title (optional - if not provided, no header is shown) */
  title?: string;
  children: React.ReactNode;
  /** Optional max-width class (default: 'max-w-md') */
  maxWidth?: string;
  /** Whether to show the close button in header (default: true) */
  showCloseButton?: boolean;
  /** Optional footer actions */
  footer?: React.ReactNode;
  /** Custom body padding class (default: 'px-6 pb-4', plus 'pt-5' without a title) */
  bodyClassName?: string;
};

const closeButtonClass = 'p-1 shrink-0 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-white dark:hover:bg-gray-700';

/**
 * A generic modal wrapper component that provides consistent behavior:
 * - Click outside to close (on backdrop)
 * - Escape key to close
 */
const ModalWrapper: React.FC<ModalWrapperProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = 'max-w-md',
  showCloseButton = true,
  footer,
  bodyClassName
}) => {
  const { t } = useTranslation();
  const hasBody = React.Children.toArray(children).length > 0;
  const bodyClass = bodyClassName ?? (title ? 'px-6 pb-4' : 'px-6 pt-5 pb-4');

  /**
   * Handle escape key press to close modal.
   */
  const handleKeyDown = useCallback((e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      onClose();
    }
  }, [onClose]);

  /**
   * Add/remove escape key listener when modal opens/closes.
   */
  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      return (): void => {
        document.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, handleKeyDown]);

  if (!isOpen) {
    return null;
  }

  /**
   * Handle mousedown on the container (outside modal content) to close.
   */
  const handleContainerMouseDown = (e: React.MouseEvent<HTMLDivElement>): void => {
    // Only close if the press started directly on the container, not the modal content
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-gray-600/50 backdrop-blur-sm dark:bg-black/70" />
      <div className="fixed inset-0 overflow-y-auto">
        {/* Pressing outside the panel closes the modal */}
        <div className="flex min-h-full items-center justify-center p-4" onMouseDown={handleContainerMouseDown}>
          <div className={`relative overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl dark:border-gray-600 dark:bg-gray-800 dark:shadow-2xl w-full ${maxWidth}`}>
            {/* Header */}
            {title && (
              <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4">
                <h2 className="min-w-0 text-lg font-semibold leading-6 text-gray-900 dark:text-white break-words">
                  {title}
                </h2>
                {showCloseButton && (
                  <button type="button" className={`-m-1 ${closeButtonClass}`} onClick={onClose}>
                    <span className="sr-only">{t('common.close')}</span>
                    <Icon name="x" className="h-5 w-5" />
                  </button>
                )}
              </div>
            )}

            {/* Floating close button when no title */}
            {!title && showCloseButton && (
              <button type="button" className={`absolute top-3 right-3 z-10 ${closeButtonClass}`} onClick={onClose}>
                <span className="sr-only">{t('common.close')}</span>
                <Icon name="x" className="h-5 w-5" />
              </button>
            )}

            {/* Body */}
            {hasBody && (
              <div className={bodyClass}>
                {children}
              </div>
            )}

            {footer && (
              <div className={`px-6 pb-5 ${title || hasBody ? '' : 'pt-5'}`}>
                {footer}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ModalWrapper;
