import { isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import { formatCardValue } from '@aliasvault/client/items/fieldRules/CreditCardRules';
import { getFieldOptionLabel } from '@aliasvault/client/items/fieldRules/FieldOptions';
import { previousFieldValues } from '@aliasvault/client/utilities/FieldHistory';
import { FieldTypes, getFieldLabelKey } from '@aliasvault/models/vault';
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { FormInputCopyToClipboard } from '@/entrypoints/popup/components/Forms/FormInputCopyToClipboard';
import Icon from '@/entrypoints/popup/components/Icons/Icon';
import { useDb } from '@/entrypoints/popup/context/DbContext';
import { useDateDisplay } from '@/entrypoints/popup/context/DisplayFormatContext';

import { logFailure } from '@/utils/Diagnostics';

import FieldHistoryModal from './FieldHistoryModal';

import type { ItemField } from '@aliasvault/models/vault';

type FieldBlockProps = {
  field: ItemField;
  itemId?: string;
  manifestId?: string;
  /** Whether to hide the label (useful when label is already shown as section header) */
  hideLabel?: boolean;
}

/** URL pattern for detecting links in text */
const URL_PATTERN = /(https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|www\.[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9]+\.[^\s]{2,}|www\.[a-zA-Z0-9]+\.[^\s]{2,})/g;

/**
 * Split text into parts, separating URLs from regular text.
 */
const splitTextAndUrls = (text: string): { type: 'text' | 'url'; content: string; href?: string }[] => {
  const parts: { type: 'text' | 'url'; content: string; href?: string }[] = [];
  let lastIndex = 0;
  let match;

  // Reset regex state
  URL_PATTERN.lastIndex = 0;

  while ((match = URL_PATTERN.exec(text)) !== null) {
    // Add text before the URL
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }

    // Add the URL
    const url = match[0];
    const href = url.startsWith('http') ? url : `http://${url}`;
    parts.push({ type: 'url', content: url, href });

    lastIndex = match.index + url.length;
  }

  // Add remaining text
  if (lastIndex < text.length) {
    parts.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return parts;
};

/**
 * Render text with clickable links.
 */
const TextWithLinks: React.FC<{ text: string }> = ({ text }) => {
  const parts = splitTextAndUrls(text);

  return (
    <>
      {parts.map((part, index) => {
        if (part.type === 'url') {
          return (
            <a
              key={index}
              href={part.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300"
            >
              {part.content}
            </a>
          );
        }
        return <React.Fragment key={index}>{part.content}</React.Fragment>;
      })}
    </>
  );
};

/**
 * Dynamic field block component that renders based on field type.
 * Uses the same FormInputCopyToClipboard component as existing credential blocks.
 */
const FieldBlock: React.FC<FieldBlockProps> = ({ field, itemId, manifestId, hideLabel = false }) => {
  const { t, i18n } = useTranslation();
  const dbContext = useDb();
  const dates = useDateDisplay();
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [historyCount, setHistoryCount] = useState<number>(0);

  /* Get translated label for this field. System fields use fieldLabels.* translations, custom fields use their stored label */
  const label = field.IsCustomField
    ? (field.Label || field.FieldKey)
    : t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey });

  // Check if this field has history enabled
  const hasHistoryEnabled = field.EnableHistory === true;

  /**
   * Check if there's meaningful history available.
   * Only show history icon if:
   * 1. There are more than 1 history records, OR
   * 2. There is exactly 1 history record but its value differs from current value
   */
  useEffect(() => {
    if (hasHistoryEnabled && itemId && manifestId && dbContext?.sqliteClient) {
      try {
        const history = dbContext.sqliteClient.items.getFieldHistory({ Id: itemId, ManifestId: manifestId }, field.FieldKey);

        setHistoryCount(previousFieldValues(history, field.Value).length);
      } catch (error) {
        logFailure('[FieldBlock] Error checking history', error);
      }
    }
  }, [hasHistoryEnabled, itemId, manifestId, field.FieldKey, field.Value, dbContext?.sqliteClient]);

  // Skip rendering if no value
  const isUncheckedCheckbox = field.FieldType === FieldTypes.Checkbox && !isCheckboxChecked(Array.isArray(field.Value) ? field.Value[0] : field.Value);
  if (isUncheckedCheckbox || !field.Value || (typeof field.Value === 'string' && field.Value.trim() === '')) {
    return null;
  }

  const values = Array.isArray(field.Value) ? field.Value : [field.Value];

  // Handle multi-value fields (like multiple URLs)
  if (values.length > 1) {
    return (
      <div className="space-y-2">
        {values.map((value, idx) => (
          <FormInputCopyToClipboard
            key={`${field.FieldKey}-${idx}`}
            id={`${field.FieldKey}-${idx}`}
            label={idx === 0 ? label : `${label} ${idx + 1}`}
            value={value}
            type={field.FieldType === FieldTypes.Password ? 'password' : 'text'}
            itemId={itemId}
            manifestId={manifestId}
          />
        ))}
      </div>
    );
  }

  const value = values[0];
  const displayValue = getFieldOptionLabel(field.FieldKey, value, t, i18n.language) ?? (field.FieldType === FieldTypes.Date ? dates.calendarDate(value) : value);

  // History button component that can be added to any field label
  const HistoryButton = historyCount > 0 && itemId ? (
    <button
      type="button"
      onClick={() => setShowHistoryModal(true)}
      className="ml-2 inline-flex items-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 focus:outline-none"
      title={t('items.viewHistory')}
    >
      <Icon name="clock" className="h-4 w-4" />
    </button>
  ) : null;

  // History modal component
  const HistoryModal = showHistoryModal && itemId && manifestId ? (
    <FieldHistoryModal
      isOpen={showHistoryModal}
      onClose={() => setShowHistoryModal(false)}
      itemId={itemId}
      manifestId={manifestId}
      fieldKey={field.FieldKey}
      fieldLabel={label}
      currentValue={field.Value}
      fieldType={field.FieldType}
      isHidden={field.IsHidden}
    />
  ) : null;

  // Render based on field type
  switch (field.FieldType) {
    case FieldTypes.Checkbox:
      return (
        <div>
          <span className="block mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">{label}</span>
          <span id={field.FieldKey} className="inline-flex items-center gap-1.5 text-sm text-gray-900 dark:text-white">
            <Icon name="check" className="w-4 h-4 text-primary-600 dark:text-primary-400" />
            {t('common.yes')}
          </span>
        </div>
      );

    case FieldTypes.Password:
    case FieldTypes.Hidden:
      return (
        <>
          <FormInputCopyToClipboard
            id={field.FieldKey}
            label={label}
            value={value}
            formattedValue={formatCardValue(field.FieldKey, value)}
            type="password"
            labelSuffix={HistoryButton}
            itemId={itemId}
            manifestId={manifestId}
          />
          {HistoryModal}
        </>
      );

    case FieldTypes.TextArea:
      // Use safe React rendering for multi-line text with clickable links
      return (
        <div>
          {!hideLabel && (
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              {label}
            </label>
          )}
          <div className="p-4 bg-gray-50 rounded-lg dark:bg-gray-700">
            <p className="text-gray-900 dark:text-gray-100 whitespace-pre-wrap">
              <TextWithLinks text={value} />
            </p>
          </div>
        </div>
      );

    case FieldTypes.Email:
    case FieldTypes.URL:
    case FieldTypes.Phone:
    case FieldTypes.Date:
    case FieldTypes.Number:
    case FieldTypes.Text:
    default:
      return (
        <>
          <FormInputCopyToClipboard
            id={field.FieldKey}
            label={label}
            value={displayValue}
            type="text"
            labelSuffix={HistoryButton}
            itemId={itemId}
            manifestId={manifestId}
          />
          {HistoryModal}
        </>
      );
  }
};

export default FieldBlock;
