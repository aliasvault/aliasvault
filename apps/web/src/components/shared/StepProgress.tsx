import React from 'react';

type StepProgressProps = {
  step: number;
  total: number;
  label: string;
  className?: string;
};

/**
 * Progress through a wizard: one bar segment per step, filled up to the current one, with a label below.
 */
const StepProgress: React.FC<StepProgressProps> = ({ step, total, label, className = 'mb-4' }) => (
  <div className={className}>
    <div className="flex gap-2" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <div key={index} className={`h-1.5 flex-1 rounded-full ${index < step ? 'bg-primary-500' : 'bg-gray-200 dark:bg-gray-700'}`} />
      ))}
    </div>
    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{label}</p>
  </div>
);

export default StepProgress;
