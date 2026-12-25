import React from 'react';

import RingLoadingIndicator from '@/components/loading/RingLoadingIndicator';

/**
 * Inline loading indicator shown while a page loads its data.
 */
const LoadingIndicator: React.FC = () => <RingLoadingIndicator size="md" className="py-4" />;

export default LoadingIndicator;
