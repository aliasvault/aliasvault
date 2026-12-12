import React from 'react';

import Icon from '@/components/shared/Icon';

type AddFieldButtonProps = {
  id?: string;
  label?: string;
  title?: string;
  onClick: (e: React.MouseEvent) => void;
  isMenuOpen?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
};

const IDLE_CLASSES = 'text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-600 hover:text-primary-600 dark:hover:text-primary-400 hover:border-primary-500 hover:bg-gray-100 dark:hover:bg-gray-700';
const ACTIVE_CLASSES = 'text-primary-600 dark:text-primary-400 border-primary-500 bg-gray-100 dark:bg-gray-700';

/**
 * The dashed "+" button in a section title that adds an optional field, as a "+ Label" pill or a plain "+" square.
 */
const AddFieldButton: React.FC<AddFieldButtonProps> = ({ id, label, title, onClick, isMenuOpen, ref }) => (
  <button ref={ref} id={id} type="button" onClick={onClick} title={title} aria-haspopup={isMenuOpen === undefined ? undefined : 'menu'} aria-expanded={isMenuOpen} className={`inline-flex items-center border border-dashed transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 active:scale-95 ${isMenuOpen ? ACTIVE_CLASSES : IDLE_CLASSES} ${label ? 'gap-1 px-2 py-0.5 text-xs rounded-full' : 'justify-center w-7 h-7 rounded-md'}`}>
    <Icon name="plus" className={label ? 'w-2.5 h-2.5 -ml-0.5' : 'w-4 h-4'} strokeWidth={label ? 2.5 : 2} />
    {label && <span>{label}</span>}
  </button>
);

export default AddFieldButton;
