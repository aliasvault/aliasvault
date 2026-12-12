import React from 'react';

import Icon from '@/components/shared/Icon';

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  /** Shows the selected label dimmed, for an empty choice. */
  isPlaceholder?: boolean;
};

/**
 * Full width select with proper form styling.
 */
const Select: React.FC<SelectProps> = ({ children, isPlaceholder = false, ...rest }) => (
  <div className="relative">
    <select className={`appearance-none outline-0 shadow-sm bg-gray-50 border border-gray-300 ${isPlaceholder ? 'text-gray-400 dark:text-gray-500' : 'text-gray-900 dark:text-white'} sm:text-sm rounded-lg focus:ring-primary-500 focus:border-primary-500 block w-full p-2.5 pr-10 dark:bg-gray-700 dark:border-gray-600 dark:focus:ring-primary-500 dark:focus:border-primary-500 dark:[color-scheme:dark]`} {...rest}>
      {children}
    </select>
    <Icon name="chevron-down" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 dark:text-gray-400" />
  </div>
);

export default Select;
