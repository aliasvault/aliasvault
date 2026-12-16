import React from 'react';

import RingLoadingIndicator from '@/components/loading/RingLoadingIndicator';

/**
 * Shows a spinner over its content while loading, then fades the content in.
 */
const LoadingFrame: React.FC<{ isLoading: boolean; className?: string; children: React.ReactNode }> = ({ isLoading, className = '', children }) => (
  <div className="relative">
    {isLoading && (
      <div className="absolute inset-0 flex justify-center items-center">
        <RingLoadingIndicator size="md" />
      </div>
    )}
    <div className={`${isLoading ? 'invisible opacity-0' : 'opacity-100'} transition-opacity duration-300 ${className}`}>
      {children}
    </div>
  </div>
);

export default LoadingFrame;
