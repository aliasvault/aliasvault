import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Platform, Pressable, StyleSheet, TextInput, TouchableHighlight, TouchableOpacity, View } from 'react-native';

import { formatDatePlaceholder, formatDateTyping, formatDateValue, joinIsoDate, normalizeDateValue, splitIsoDate } from '@aliasvault/client/utilities/DisplayFormat';

import { useColors, useColorScheme } from '@/hooks/useColorScheme';

import { ModalBackdrop } from '@/components/common/ModalBackdrop';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';
import { useDisplayFormat } from '@/context/DisplayFormatContext';

type DateFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
};

/**
 * The local date of a stored date (YYYY-MM-DD), or null when there is none.
 */
const toDate = (isoValue: string | null): Date | null => {
  const parts = splitIsoDate(isoValue ?? '');
  return parts.year ? new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) : null;
};

/**
 * The stored value (YYYY-MM-DD) of a picked date.
 */
const toValue = (date: Date): string => joinIsoDate({ year: String(date.getFullYear()), month: String(date.getMonth() + 1), day: String(date.getDate()) }) ?? '';

/**
 * Open native picker with a default date of 30 years ago if no value is set yet.
 */
const defaultDate = (): Date => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 30);
  return date;
};

/**
 * Date input typed in the user's date format.
 */
export function DateField({ label, value, onChange, testID }: DateFieldProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const colorScheme = useColorScheme();
  const displayFormat = useDisplayFormat();
  const isoValue = normalizeDateValue(value, displayFormat.dateFormat);
  const current = toDate(isoValue);
  const [typed, setTyped] = useState<string | null>(null);
  const [emitted, setEmitted] = useState(value);
  const [focused, setFocused] = useState(false);
  const [pendingDate, setPendingDate] = useState<Date | null>(null);

  // A value set from outside (such as a regenerated identity) replaces what was typed.
  if (value !== emitted) {
    setEmitted(value);
    setTyped(null);
  }

  const placeholder = formatDatePlaceholder(displayFormat.dateFormat, t('items.birthDatePlaceholder'));
  const accessibilityLabel = label || t('itemTypes.fieldTypes.date');
  const showError = isoValue === null && !focused;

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
    const formatted = formatDateTyping(text, displayFormat.dateFormat);
    setTyped(formatted);
    emit(normalizeDateValue(formatted, displayFormat.dateFormat) ?? formatted);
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
   * Take a date picked or removed in the picker.
   */
  const handlePicked = (next: string): void => {
    setTyped(null);
    emit(next);
  };

  /**
   * Open the native picker on the current date.
   */
  const openPicker = (): void => {
    const start = current ?? defaultDate();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: start,
        mode: 'date',
        maximumDate: new Date(),
        neutralButton: current ? { label: t('common.remove') } : undefined,
        /**
         * Store the date when the dialog is confirmed, or clear it on remove.
         */
        onChange: (event, date) => {
          if (event.type === 'neutralButtonPressed') {
            handlePicked('');
          } else if (event.type === 'set' && date) {
            handlePicked(toValue(date));
          }
        },
      });
      return;
    }
    setPendingDate(start);
  };

  const styles = StyleSheet.create({
    box: {
      alignItems: 'center',
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      flexDirection: 'row',
    },
    calendarButton: {
      borderLeftColor: colors.accentBorder,
      borderLeftWidth: 1,
      padding: 10,
    },
    boxError: {
      borderColor: colors.destructive,
    },
    container: {
      marginBottom: 4,
    },
    errorText: {
      color: colors.destructive,
      fontSize: 12,
      marginTop: 4,
    },
    input: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      marginRight: 5,
      padding: 10,
    },
    label: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: 4,
    },
    modalOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    picker: {
      alignSelf: 'center',
    },
    sheet: {
      backgroundColor: colors.modalSurface,
      borderTopLeftRadius: 12,
      borderTopRightRadius: 12,
      // No safe area padding: the empty band below the wheels' last row already sits behind the home indicator.
    },
    sheetButton: {
      color: colors.primary,
      fontSize: 16,
      padding: 16,
    },
    sheetButtonBold: {
      fontWeight: '600',
    },
    sheetButtonDestructive: {
      color: colors.destructive,
    },
    sheetButtons: {
      borderBottomColor: colors.accentBorder,
      borderBottomWidth: 1,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
  });

  return (
    <View style={styles.container}>
      {label ? <ThemedText style={styles.label}>{label}</ThemedText> : null}
      <View style={[styles.box, showError ? styles.boxError : null]}>
        <TextInput
          style={styles.input}
          value={typed ?? formatDateValue(value, displayFormat)}
          onChangeText={handleTyping}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          autoComplete="off"
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel={accessibilityLabel}
          testID={testID}
        />
        <TouchableHighlight style={styles.calendarButton} onPress={openPicker} underlayColor={colors.accentBackground} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
          <UiIcon name="calendar" size={20} color={colors.primary} />
        </TouchableHighlight>
      </View>
      {showError && <ThemedText style={styles.errorText}>{t('validation.invalidDate', { format: placeholder })}</ThemedText>}
      {Platform.OS === 'ios' && (
        <Modal visible={pendingDate !== null} transparent animationType="slide" onRequestClose={() => setPendingDate(null)}>
          <ModalBackdrop />
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setPendingDate(null)} accessibilityLabel={t('common.cancel')} />
            <View style={styles.sheet}>
              <View style={styles.sheetButtons}>
                <TouchableOpacity onPress={() => setPendingDate(null)}>
                  <ThemedText style={styles.sheetButton}>{t('common.cancel')}</ThemedText>
                </TouchableOpacity>
                {current && (
                  <TouchableOpacity onPress={() => {
                    handlePicked('');
                    setPendingDate(null);
                  }}>
                    <ThemedText style={[styles.sheetButton, styles.sheetButtonDestructive]}>{t('common.remove')}</ThemedText>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => {
                  if (pendingDate) {
                    handlePicked(toValue(pendingDate));
                  }
                  setPendingDate(null);
                }}>
                  <ThemedText style={[styles.sheetButton, styles.sheetButtonBold]}>{t('common.ok')}</ThemedText>
                </TouchableOpacity>
              </View>
              {pendingDate && (
                <DateTimePicker style={styles.picker} value={pendingDate} mode="date" display="spinner" maximumDate={new Date()} themeVariant={colorScheme === 'dark' ? 'dark' : 'light'} onChange={(_, date) => date && setPendingDate(date)} />
              )}
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
