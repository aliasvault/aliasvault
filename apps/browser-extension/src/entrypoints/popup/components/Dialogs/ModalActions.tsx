import React from 'react';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

/** Look of a modal action button: one primary (or danger) per modal, secondary for Cancel, Back and the like. */
export type ModalButtonVariant = 'primary' | 'secondary' | 'danger';

const VARIANT_CLASSES: Record<ModalButtonVariant, string> = {
  primary: 'text-white bg-primary-600 hover:bg-primary-700 focus-visible:ring-primary-500',
  secondary: 'text-gray-900 bg-white ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus-visible:ring-primary-500 dark:text-white dark:bg-gray-700 dark:ring-gray-600 dark:hover:bg-gray-600',
  danger: 'text-white bg-red-600 hover:bg-red-700 focus-visible:ring-red-500',
};

type ModalButtonProps = {
  children: React.ReactNode;
  variant?: ModalButtonVariant;
  id?: string;
  type?: 'button' | 'submit';
  form?: string;
  disabled?: boolean;
  /** Shows a spinner and disables the button while a request runs. */
  isLoading?: boolean;
  fullWidth?: boolean;
  onClick?: () => void;
};

/**
 * Action button in the footer of a modal.
 */
export const ModalButton: React.FC<ModalButtonProps> = ({ children, variant = 'primary', id, type = 'button', form, disabled = false, isLoading = false, fullWidth = false, onClick }) => (
  <button
    id={id}
    type={type}
    form={form}
    disabled={disabled || isLoading}
    onClick={onClick}
    className={`inline-flex items-center justify-center gap-2 text-center rounded-md px-3 py-2 text-sm font-semibold shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 disabled:opacity-50 disabled:cursor-not-allowed ${fullWidth ? 'w-full' : ''} ${isLoading ? 'disabled:opacity-100 disabled:cursor-wait' : ''} ${VARIANT_CLASSES[variant]}`}
  >
    {isLoading && <Icon name="spinner" className="animate-spin -ml-1 h-4 w-4" />}
    {children}
  </button>
);

type ModalActionsProps = {
  children: React.ReactNode;
  className?: string;
};

/**
 * Footer row of modal actions with equal-width buttons; labels that do not fit stack the buttons, primary on top.
 */
const ModalActions: React.FC<ModalActionsProps> = ({ children, className = '' }) => (
  <div className={`flex flex-wrap-reverse gap-2 *:flex-1 *:min-w-fit ${className}`}>
    {children}
  </div>
);

export default ModalActions;
