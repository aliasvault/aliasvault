import React from 'react';

type RadioInputProps = {
  name: string;
  isSelected: boolean;
  onSelect: () => void;
};

/**
 * A radio button in the look of the checkboxes; browsers draw a black ring around a native one in the brand color.
 */
const RadioInput: React.FC<RadioInputProps> = ({ name, isSelected, onSelect }) => (
  <input
    type="radio"
    name={name}
    checked={isSelected}
    onChange={onSelect}
    className="w-4 h-4 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-gray-300 bg-white checked:border-[5px] checked:border-primary-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:border-gray-500 dark:bg-gray-800 dark:checked:border-primary-500 dark:checked:bg-white"
  />
);

export default RadioInput;
