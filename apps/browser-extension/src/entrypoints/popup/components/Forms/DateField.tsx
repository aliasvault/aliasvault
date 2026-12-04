import { DateFormats, formatDate, formatDatePlaceholder, formatDateTyping, formatDateValue, normalizeDateValue } from '@aliasvault/client/utilities/DisplayFormat';
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { useDisplayFormat } from '@/entrypoints/popup/context/DisplayFormatContext';

type DateFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/**
 * Date input in the user's date format with a calendar picker.
 */
const DateField: React.FC<DateFieldProps> = ({ id, label, value, onChange }) => {
  const { t } = useTranslation();
  const format = useDisplayFormat();
  const pickerRef = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [emitted, setEmitted] = useState(value);
  const [focused, setFocused] = useState(false);

  // A value set from outside (such as a regenerated alias) replaces what was typed.
  if (value !== emitted) {
    setEmitted(value);
    setTyped(null);
  }

  const isoValue = normalizeDateValue(value, format.dateFormat);
  const placeholder = formatDatePlaceholder(format.dateFormat, t('items.birthDatePlaceholder'));
  const pickerLabel = label || t('itemTypes.fieldTypes.date');

  /**
   * Emit a new value and remember it, so it is not mistaken for a change from outside.
   */
  const emit = (next: string): void => {
    setEmitted(next);
    onChange(next);
  };

  /**
   * Place the separators while typing, and emit the date once it is complete and real.
   */
  const handleTyping = (text: string): void => {
    const formatted = formatDateTyping(text, format.dateFormat);
    setTyped(formatted);
    emit(normalizeDateValue(formatted, format.dateFormat) ?? formatted);
  };

  /**
   * Take the date picked in the browser's date picker.
   */
  const handlePicked = (picked: string): void => {
    setTyped(null);
    emit(picked);
  };

  /**
   * Show a valid typed date in the date format once the field is left.
   */
  const handleBlur = (): void => {
    setFocused(false);
    if (isoValue !== null) {
      setTyped(null);
    }
  };

  /**
   * Open the browser's date picker; where it cannot be opened from script, focus its input instead.
   */
  const openPicker = (): void => {
    const picker = pickerRef.current;
    if (!picker) {
      return;
    }
    try {
      if ('showPicker' in picker) {
        picker.showPicker();
        return;
      }
    } catch {
      // Not allowed here (such as some Firefox popups), fall back to focus.
    }
    picker.focus();
  };

  const showError = isoValue === null && !focused;
  const today = formatDate(new Date(), { ...format, dateFormat: DateFormats.YearMonthDayDash });

  return (
    <div>
      {label && <label htmlFor={id} className="block mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>}
      <div className="relative">
        <input
          type="text"
          id={id}
          value={typed ?? formatDateValue(value, format)}
          onChange={e => handleTyping(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          placeholder={placeholder}
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={showError}
          className={`block text-sm w-full rounded-lg shadow-sm border ${showError ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'} text-gray-900 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-700 dark:text-white dark:placeholder-gray-400 py-2 pl-3 pr-10`}
        />
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={isoValue ?? ''}
          max={today}
          onChange={e => handlePicked(e.target.value)}
          className="absolute right-0 bottom-0 h-full w-10 opacity-0 pointer-events-none"
        />
        <button
          type="button"
          onClick={openPicker}
          title={pickerLabel}
          aria-label={pickerLabel}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors duration-200"
        >
          <Icon name="calendar" className="w-4 h-4" />
        </button>
      </div>
      {showError && <p className="mt-1 text-sm text-red-500">{t('validation.invalidDate', { format: placeholder })}</p>}
    </div>
  );
};

export default DateField;
