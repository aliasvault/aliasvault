import React from 'react';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

/**
 * Full width select with the settings styling and its own chevron, so the arrow keeps its distance from the edge.
 */
const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ children, ...rest }) => (
  <div className="relative">
    <select className="appearance-none block w-full pl-3 pr-9 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-md text-gray-900 dark:text-white focus:ring-primary-500 focus:border-primary-500" {...rest}>
      {children}
    </select>
    <Icon name="chevron-down" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 dark:text-gray-400" />
  </div>
);

export default Select;
