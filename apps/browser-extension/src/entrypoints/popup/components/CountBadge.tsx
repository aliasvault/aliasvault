import React from 'react';

/**
 * A small round badge with a count of things that need attention, like the mobile app's tab and settings badges.
 */
const CountBadge: React.FC<{ count: number; className?: string }> = ({ count, className = '' }) => (
  <span className={`inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary-500 text-white text-[10px] font-semibold leading-none ${className}`}>
    {count}
  </span>
);

export default CountBadge;
