import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native';

import { isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import { formatCardValue } from '@aliasvault/client/items/fieldRules/CreditCardRules';
import { getFieldOptionLabel } from '@aliasvault/client/items/fieldRules/FieldOptions';
import { previousFieldValues } from '@aliasvault/client/utilities/FieldHistory';
import { getLinkHref, splitTextLinks } from '@aliasvault/client/utilities/TextLinks';
import type { ItemRef } from '@aliasvault/client/database/ItemRef';
import type { ItemField } from '@aliasvault/models/vault';
import { FieldTypes, getFieldLabelKey } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';
import { useDb } from '@/context/DbContext';
import { useDateDisplay } from '@/context/DisplayFormatContext';

import FormInputCopyToClipboard, { FIELD_ROW_HEIGHT } from '@/components/form/FormInputCopyToClipboard';
import FieldHistorySheet from '@/components/items/FieldHistorySheet';

type FieldBlockProps = {
  field: ItemField;
  item?: ItemRef;
  /** Whether to hide the label (useful when label is already shown as section header) */
  hideLabel?: boolean;
}

/**
 * Dynamic field block component that renders based on field type.
 * Supports all field types with automatic history tracking when enabled.
 */
const FieldBlock: React.FC<FieldBlockProps> = ({ field, item, hideLabel = false }) => {
  const itemId = item?.Id;
  const itemManifestId = item?.ManifestId;
  const { t, i18n } = useTranslation();
  const colors = useColors();
  const dbContext = useDb();
  const dates = useDateDisplay();
  const [showHistorySheet, setShowHistorySheet] = useState(false);
  const [historyCount, setHistoryCount] = useState<number>(0);

  /* Get translated label for this field. System fields use fieldLabels.* translations, custom fields use their stored label */
  const label = field.IsCustomField
    ? (field.Label || field.FieldKey)
    : t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey });

  // Check if this field has history enabled
  const hasHistoryEnabled = field.EnableHistory === true;

  // Check if there's meaningful history available
  // Only show history icon if:
  // 1. There are more than 1 history records, OR
  // 2. There is exactly 1 history record but its value differs from current value
  useEffect(() => {
    if (hasHistoryEnabled && itemId && itemManifestId && dbContext?.sqliteClient) {
      const checkHistory = async (): Promise<void> => {
        if (!dbContext.sqliteClient) return;

        try {
          const history = await dbContext.sqliteClient.items.getFieldHistory({ Id: itemId, ManifestId: itemManifestId }, field.FieldKey);

          setHistoryCount(previousFieldValues(history, field.Value).length);
        } catch (error) {
          console.error('[FieldBlock] Error checking history:', error);
        }
      };

      void checkHistory();
    }
  }, [hasHistoryEnabled, itemId, itemManifestId, field.FieldKey, field.Value, dbContext?.sqliteClient]);

  // Skip rendering if no value
  const isUncheckedCheckbox = field.FieldType === FieldTypes.Checkbox && !isCheckboxChecked(Array.isArray(field.Value) ? field.Value[0] : field.Value);
  if (isUncheckedCheckbox || !field.Value || (typeof field.Value === 'string' && field.Value.trim() === '')) {
    return null;
  }

  const values = Array.isArray(field.Value) ? field.Value : [field.Value];

  const styles = StyleSheet.create({
    checkboxContainer: {
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      padding: 12,
    },
    checkboxLabel: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: 4,
    },
    checkboxValue: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '500',
    },
    checkboxValueRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 6,
    },
    container: {
      // Used for TextArea wrapper
    },
    historyButton: {
      marginLeft: 4,
      padding: 4,
    },
    textAreaContainer: {
      backgroundColor: colors.accentBackground,
      borderRadius: 8,
      justifyContent: 'center',
      minHeight: FIELD_ROW_HEIGHT,
      padding: 12,
    },
    textAreaLabel: {
      color: colors.textMuted,
      fontSize: 12,
    },
    textAreaLabelRow: {
      alignItems: 'center',
      flexDirection: 'row',
      marginBottom: 8,
    },
    textAreaText: {
      color: colors.text,
      fontSize: 16,
      lineHeight: 22,
    },
    linkText: {
      color: colors.primary,
      textDecorationLine: 'underline',
    },
    multiValueContainer: {
      gap: 8,
    },
  });

  /**
   * Render TextArea field type with URL detection.
   */
  const renderTextArea = (value: string): React.ReactNode => {
    const segments = splitTextLinks(value).map((part, idx) => {
      const href = part.href;
      return href ? (
        <Text key={idx} style={[styles.textAreaText, styles.linkText]} onPress={() => void Linking.openURL(href)} selectable={true}>
          {part.text}
        </Text>
      ) : (
        <Text key={idx} style={styles.textAreaText} selectable={true}>
          {part.text}
        </Text>
      );
    });

    return (
      <View>
        {!hideLabel && (
          <View style={styles.textAreaLabelRow}>
            <Text style={styles.textAreaLabel}>{label}</Text>
            {HistoryButton}
          </View>
        )}
        <View style={styles.textAreaContainer}>
          <Text selectable={true}>{segments}</Text>
        </View>
      </View>
    );
  };

  /**
   * Render history button if history is available.
   */
  const HistoryButton = historyCount > 0 && itemId ? (
    <TouchableOpacity
      style={styles.historyButton}
      onPress={() => setShowHistorySheet(true)}
      accessibilityLabel={t('items.viewHistory')}
    >
      <MaterialIcons
        name="history"
        size={18}
        color={colors.textMuted}
      />
    </TouchableOpacity>
  ) : null;

  /**
   * Render the history sheet.
   */
  const HistorySheet = showHistorySheet && itemId && itemManifestId ? (
    <FieldHistorySheet
      isOpen={showHistorySheet}
      onClose={() => setShowHistorySheet(false)}
      item={{ Id: itemId, ManifestId: itemManifestId }}
      fieldKey={field.FieldKey}
      fieldLabel={label}
      currentValue={field.Value}
      fieldType={field.FieldType}
      isHidden={field.IsHidden}
    />
  ) : null;

  // Handle multi-value fields (like multiple URLs)
  if (values.length > 1) {
    return (
      <View style={styles.multiValueContainer}>
        {values.map((value, idx) => (
          <FormInputCopyToClipboard
            key={`${field.FieldKey}-${idx}`}
            label={hideLabel ? '' : (idx === 0 ? label : `${label} ${idx + 1}`)}
            value={value}
            type={field.FieldType === FieldTypes.Password || field.IsHidden ? 'password' : 'text'}
            labelSuffix={idx === 0 ? HistoryButton : undefined}
            item={item}
          />
        ))}
        {HistorySheet}
      </View>
    );
  }

  const value = values[0];
  const displayValue = getFieldOptionLabel(field.FieldKey, value, t, i18n.language) ?? (field.FieldType === FieldTypes.Date ? dates.calendarDate(value) : value);

  // Render based on field type
  switch (field.FieldType) {
    case FieldTypes.Checkbox:
      return (
        <View style={styles.checkboxContainer}>
          {!hideLabel && <Text style={styles.checkboxLabel}>{label}</Text>}
          <View style={styles.checkboxValueRow}>
            <MaterialIcons name="check" size={18} color={colors.primary} />
            <Text style={styles.checkboxValue}>{t('common.yes')}</Text>
          </View>
        </View>
      );

    case FieldTypes.Password:
    case FieldTypes.Hidden:
      return (
        <>
          <FormInputCopyToClipboard
            label={hideLabel ? '' : label}
            value={value}
            formattedValue={formatCardValue(field.FieldKey, value)}
            type="password"
            labelSuffix={HistoryButton}
            item={item}
          />
          {HistorySheet}
        </>
      );

    case FieldTypes.TextArea:
      return (
        <View style={styles.container}>
          {renderTextArea(value)}
          {HistorySheet}
        </View>
      );

    default:
      return (
        <>
          <FormInputCopyToClipboard
            label={hideLabel ? '' : label}
            value={displayValue}
            type="text"
            openUrl={getLinkHref(value)}
            labelSuffix={HistoryButton}
            item={item}
          />
          {HistorySheet}
        </>
      );
  }
};

export default FieldBlock;
