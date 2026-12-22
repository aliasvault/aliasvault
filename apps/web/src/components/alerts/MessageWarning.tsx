import React from 'react';

import Icon from '@/components/shared/Icon';

/**
 * Red warning box, for an action that destroys data.
 */
const MessageWarning: React.FC<{ message: string }> = ({ message }) => {
  if (!message) {
    return null;
  }
  return (
    <div role="alert" className="flex items-start gap-3 p-4 mb-4 text-sm rounded-lg bg-red-50 border border-red-300 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200">
      <Icon name="exclamation" className="shrink-0 w-5 h-5 text-red-600 dark:text-red-400" />
      <div className="flex-1 min-w-0">{message}</div>
    </div>
  );
};

export default MessageWarning;
