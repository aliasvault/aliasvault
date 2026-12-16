import React from 'react';

/**
 * Shows a spinner over its content while loading, then fades the content in.
 */
const LoadingFrame: React.FC<{ isLoading: boolean; className?: string; children: React.ReactNode }> = ({ isLoading, className = '', children }) => (
  <div className="relative">
    {isLoading && (
      <div className="absolute inset-0 flex justify-center items-center" role="status">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary-500"></div>
      </div>
    )}
    <div className={`${isLoading ? 'invisible opacity-0' : 'opacity-100'} transition-opacity duration-300 ${className}`}>
      {children}
    </div>
  </div>
);

export default LoadingFrame;
