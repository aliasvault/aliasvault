import { DateFormats, formatDate, formatDatePlaceholder, formatDateTyping, formatDateValue, parseDateTyping } from '@aliasvault/client/utilities/DisplayFormat';
import { IdentityHelperUtils } from '@aliasvault/models/identity';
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
 * Labeled date input typed in the user's date format, with a calendar button; its value is YYYY-MM-DD, or empty while no full date is set.
 */
const EditDateFormRow: React.FC<EditDateFormRowProps> = ({ id, label, value, onChange }) => {
  const { t } = useTranslation();
  const format = useDisplayFormat();
  const pickerRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(() => formatDateValue(value, format));
  const [shown, setShown] = useState({ value, dateFormat: format.dateFormat });

  if (shown.value !== value || shown.dateFormat !== format.dateFormat) {
    setShown({ value, dateFormat: format.dateFormat });
    setText(formatDateValue(value, format));
  }

  /**
   * Keep the text, and emit the date once it is complete.
   */
  const updateText = (input: string): void => {
    const next = formatDateTyping(input, format.dateFormat);
    const date = parseDateTyping(next, format.dateFormat) ?? '';
    setText(next);
    setShown({ value: date, dateFormat: format.dateFormat });
    onChange(date);
  };

  /**
   * Take the date picked in the calendar.
   */
  const updateFromPicker = (date: string): void => {
    setText(formatDateValue(date, format));
    setShown({ value: date, dateFormat: format.dateFormat });
    onChange(date);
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

  return (
    <>
      <FormLabel htmlFor={id}>{label}</FormLabel>
      <div className="relative">
        <FormInput id={id} value={text} onValueChange={updateText} inputMode="numeric" placeholder={formatDatePlaceholder(format.dateFormat, t('items.birthDatePlaceholder'))} />
        <input ref={pickerRef} type="date" tabIndex={-1} aria-hidden="true" value={IdentityHelperUtils.normalizeBirthDate(value)} max={formatDate(new Date(), { ...format, dateFormat: DateFormats.YearMonthDayDash })} onChange={e => updateFromPicker(e.target.value)} className="absolute right-0 bottom-0 w-10 h-full opacity-0 pointer-events-none" />
        <button type="button" onClick={openPicker} aria-label={label} className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200">
          <Icon name="calendar" className="w-5 h-5" />
        </button>
      </div>
    </>
  );
};

export default EditDateFormRow;
