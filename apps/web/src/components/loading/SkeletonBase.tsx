import React from 'react';

type SkeletonBaseProps = {
  height?: number;
  additionalClasses?: string;
  children?: React.ReactNode;
};

/**
 * Skeleton placeholder for loading states.
 */
const SkeletonBase: React.FC<SkeletonBaseProps> = ({ height, additionalClasses = '', children }) => (
  <div className={`skeleton-base ${additionalClasses}`} style={height === undefined ? undefined : { height: `${height}px` }}>
    {children}
    <div className="skeleton-shimmer"></div>
  </div>
);

export default SkeletonBase;
