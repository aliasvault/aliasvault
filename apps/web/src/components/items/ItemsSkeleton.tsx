import React from 'react';
import { useTranslation } from 'react-i18next';

import SkeletonBase from '@/components/loading/SkeletonBase';

/** Placeholder cards in grid view, about one screen. */
const CARD_COUNT = 12;

/** Placeholder rows in table view. */
const ROW_COUNT = 8;

/**
 * A grey placeholder block, sized by its classes.
 */
const Bone: React.FC<{ className: string }> = ({ className }) => (
  <SkeletonBase additionalClasses={className}>
    <div className="w-full h-full bg-gray-300 dark:bg-gray-700" />
  </SkeletonBase>
);

/**
 * Placeholder for the item list while it loads, laid out like the grid or the table view.
 */
const ItemsSkeleton: React.FC<{ viewMode: 'grid' | 'table' }> = ({ viewMode }) => {
  const { t } = useTranslation();

  return (
    <div id="items-skeleton" role="status">
      <span className="sr-only">{t('common.loading')}</span>
      {viewMode === 'table' ? (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
          <div className="h-10 bg-gray-50 dark:bg-gray-700" />
          {Array.from({ length: ROW_COUNT }, (_, index) => (
            <div key={index} className="flex items-center gap-6 px-4 h-10">
              <div className="flex items-center gap-4 w-48">
                <Bone className="w-6 h-6 shrink-0" />
                <Bone className="h-4 flex-1" />
              </div>
              <Bone className="h-3 w-32 hidden md:block" />
              <Bone className="h-3 w-44 hidden md:block" />
              <Bone className="h-3 w-20 hidden lg:block" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-2 md:gap-4 md:grid-cols-4 xl:grid-cols-6">
          {Array.from({ length: CARD_COUNT }, (_, index) => (
            <div key={index} className="px-3 py-2.5 md:p-4 border rounded-lg shadow-sm bg-white border-gray-200 dark:border-gray-700 dark:bg-gray-800">
              <div className="flex flex-row items-center gap-3 pr-8 md:flex-col md:gap-0 md:mt-2 md:px-4 md:py-2">
                <Bone className="w-9 h-9 md:w-12 md:h-12 md:mb-2 shrink-0" />
                <div className="min-w-0 flex-1 md:w-full flex flex-col items-start md:items-center">
                  <div className="h-6 flex items-center"><Bone className="h-4 w-24" /></div>
                  <div className="h-5 flex items-center"><Bone className="h-3 w-32 max-w-full" /></div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ItemsSkeleton;
