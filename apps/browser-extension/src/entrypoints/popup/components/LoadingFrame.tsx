import React from 'react';

import Icon from '@/entrypoints/popup/components/Icons/Icon';

/**
 * Shows a spinner over its content while loading, then fades the content in.
 */
const LoadingFrame: React.FC<{ isLoading: boolean; children: React.ReactNode }> = ({ isLoading, children }) => (
  <div className="relative">
    {isLoading && (
      <div className="absolute inset-0 flex justify-center items-center" role="status">
        <Icon name="spinner" className="w-8 h-8 animate-spin text-primary-500" />
      </div>
    )}
    <div className={`${isLoading ? 'invisible opacity-0' : 'opacity-100'} transition-opacity duration-300`}>
      {children}
    </div>
  </div>
);

export default LoadingFrame;
