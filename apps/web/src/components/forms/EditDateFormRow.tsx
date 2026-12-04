import { DateFormats, formatDate, formatDatePlaceholder, formatDateTyping, formatDateValue, normalizeDateValue } from '@aliasvault/client/utilities/DisplayFormat';
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import FormInput from '@/components/forms/FormInput';
import FormLabel from '@/components/shared/FormLabel';
import Icon from '@/components/shared/Icon';
import { useDisplayFormat } from '@/context/DisplayFormatContext';

type EditDateFormRowProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/**
 * Date input typed in the user's date format with a calendar button.
 */
const EditDateFormRow: React.FC<EditDateFormRowProps> = ({ id, label, value, onChange }) => {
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
  const updateText = (input: string): void => {
    const formatted = formatDateTyping(input, format.dateFormat);
    setTyped(formatted);
    emit(normalizeDateValue(formatted, format.dateFormat) ?? formatted);
  };

  /**
   * Take the date picked in the calendar.
   */
  const updateFromPicker = (date: string): void => {
    setTyped(null);
    emit(date);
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
   * Open the browser's date picker.
   */
  const openPicker = (): void => {
    const picker = pickerRef.current;
    try {
      if (picker && 'showPicker' in picker) {
        picker.showPicker();
      }
    } catch (error) {
      console.error('Failed to open the date picker:', error);
    }
  };

  const showError = isoValue === null && !focused;

  return (
    <>
      {label && <FormLabel htmlFor={id}>{label}</FormLabel>}
      <div className="relative">
        <FormInput id={id} value={typed ?? formatDateValue(value, format)} onValueChange={updateText} onFocus={() => setFocused(true)} onBlur={handleBlur} inputMode="numeric" placeholder={placeholder} aria-invalid={showError} />
        <input ref={pickerRef} type="date" tabIndex={-1} aria-hidden="true" value={isoValue ?? ''} max={formatDate(new Date(), { ...format, dateFormat: DateFormats.YearMonthDayDash })} onChange={e => updateFromPicker(e.target.value)} className="absolute right-0 bottom-0 w-10 h-full opacity-0 pointer-events-none" />
        <button type="button" onClick={openPicker} aria-label={label || t('itemTypes.fieldTypes.date')} className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
          <Icon name="calendar" className="w-5 h-5" />
        </button>
      </div>
      {showError && <div className="validation-message text-red-600 dark:text-red-400 text-sm mt-1">{t('validation.invalidDate', { format: placeholder })}</div>}
    </>
  );
};

export default EditDateFormRow;
