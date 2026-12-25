import React from 'react';

import Icon from '@/components/shared/Icon';

/** Look of a modal action button: one primary (or danger) per modal, secondary for Cancel, Back and the like. */
export type ModalButtonVariant = 'primary' | 'secondary' | 'danger';

const VARIANT_CLASSES: Record<ModalButtonVariant, string> = {
  primary: 'text-white bg-primary-600 hover:bg-primary-700 focus-visible:ring-primary-500',
  secondary: 'text-gray-900 bg-white ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus-visible:ring-primary-500 dark:text-white dark:bg-gray-700 dark:ring-gray-600 dark:hover:bg-gray-600',
  danger: 'text-white bg-red-600 hover:bg-red-700 focus-visible:ring-red-500',
};

/**
 * Classes of a modal action button, full width when the actions stack on small screens.
 * @param variant - the look of the button
 */
export const getModalButtonClasses = (variant: ModalButtonVariant): string =>
  `inline-flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-semibold shadow-sm sm:w-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]}`;

type ModalButtonProps = {
  children: React.ReactNode;
  variant?: ModalButtonVariant;
  id?: string;
  type?: 'button' | 'submit';
  form?: string;
  disabled?: boolean;
  /** Shows a spinner and disables the button while a request runs. */
  isLoading?: boolean;
  onClick?: () => void;
};

/**
 * Action button in the footer of a modal.
 */
export const ModalButton: React.FC<ModalButtonProps> = ({ children, variant = 'primary', id, type = 'button', form, disabled = false, isLoading = false, onClick }) => (
  <button id={id} type={type} form={form} disabled={disabled || isLoading} onClick={onClick} className={`${getModalButtonClasses(variant)} ${isLoading ? 'disabled:opacity-100 disabled:cursor-wait' : ''}`}>
    {isLoading && <Icon name="spinner" className="animate-spin -ml-1 h-4 w-4" />}
    {children}
  </button>
);

type ModalActionsProps = {
  children: React.ReactNode;
  className?: string;
};

/**
 * Footer row of modal actions.
 */
const ModalActions: React.FC<ModalActionsProps> = ({ children, className = '' }) => (
  <div className={`flex flex-col-reverse gap-3 sm:flex-row sm:justify-end sm:gap-2 ${className}`}>
    {children}
  </div>
);

export default ModalActions;
