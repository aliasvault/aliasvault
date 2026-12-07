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

/**
 * The dashed "+" button in a section title that adds an optional field, as a "+ Label" pill or a plain "+" square.
 */
const AddFieldButton: React.FC<AddFieldButtonProps> = ({ id, label, title, onClick, isMenuOpen, ref }) => (
  <button ref={ref} id={id} type="button" onClick={onClick} title={title} aria-haspopup={isMenuOpen === undefined ? undefined : 'menu'} aria-expanded={isMenuOpen} className={`inline-flex items-center transition-colors focus:outline-none text-gray-500 dark:text-gray-400 hover:text-primary-600 dark:hover:text-primary-400 border border-dashed border-gray-300 dark:border-gray-600 hover:border-primary-400 dark:hover:border-primary-500 ${label ? 'gap-1 px-2 py-0.5 text-xs rounded-full' : 'justify-center w-7 h-7 rounded-md'}`}>
    <Icon name="plus" className={label ? 'w-2.5 h-2.5 -ml-0.5' : 'w-4 h-4'} strokeWidth={label ? 2.5 : 2} />
    {label && <span>{label}</span>}
  </button>
);

export default AddFieldButton;
