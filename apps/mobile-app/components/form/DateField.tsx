import { MaterialIcons } from '@expo/vector-icons';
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
  error?: string;
  testID?: string;
};

/**
 * The local date of a stored date (YYYY-MM-DD) at noon, or null when there is none. Noon keeps the same day when the Android
 * Material picker reads the date in UTC.
 */
const toDate = (isoValue: string | null): Date | null => {
  const parts = splitIsoDate(isoValue ?? '');
  return parts.year ? new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12) : null;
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
  date.setHours(12, 0, 0, 0);
  return date;
};

/**
 * Date input typed in the user's date format.
 */
export function DateField({ label, value, onChange, error, testID }: DateFieldProps): React.ReactNode {
  const { t } = useTranslation();
  const colors = useColors();
  const colorScheme = useColorScheme();
  const displayFormat = useDisplayFormat();
  const isoValue = normalizeDateValue(value, displayFormat.dateFormat);
  const current = toDate(isoValue);
  const [typed, setTyped] = useState<string | null>(null);
  const [emitted, setEmitted] = useState(value);
  const [pendingDate, setPendingDate] = useState<Date | null>(null);
  const [isFocused, setIsFocused] = useState(false);

  // A value set from outside (such as a regenerated identity) replaces what was typed.
  if (value !== emitted) {
    setEmitted(value);
    setTyped(null);
  }

  const displayed = typed ?? formatDateValue(value, displayFormat);
  const placeholder = formatDatePlaceholder(displayFormat.dateFormat, t('common.datePlaceholder'));
  const accessibilityLabel = label || t('itemTypes.fieldTypes.date');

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
    setIsFocused(false);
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
        design: 'material',
        title: label || undefined,
        maximumDate: new Date(),
        /**
         * Store the date when the dialog is confirmed.
         */
        onChange: (event, date) => {
          if (event.type === 'set' && date) {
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
    clearButton: {
      borderRadius: 6,
      marginRight: 4,
      padding: 6,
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
      <View style={[styles.box, error ? styles.boxError : null]}>
        <TextInput
          style={styles.input}
          value={displayed}
          onChangeText={handleTyping}
          onFocus={() => setIsFocused(true)}
          onBlur={handleBlur}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          keyboardType="number-pad"
          autoComplete="off"
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel={accessibilityLabel}
          testID={testID}
        />
        {/* Android has no clearButtonMode: the same clear button as FormField while typing. */}
        {Platform.OS === 'android' && isFocused && displayed !== '' && (
          <TouchableHighlight style={styles.clearButton} onPress={() => handleTyping('')} underlayColor={colors.accentBackground} accessibilityRole="button" accessibilityLabel={t('common.remove')}>
            <MaterialIcons name="close" size={16} color={colors.textMuted} />
          </TouchableHighlight>
        )}
        <TouchableHighlight style={styles.calendarButton} onPress={openPicker} underlayColor={colors.accentBackground} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
          <UiIcon name="calendar" size={20} color={colors.primary} />
        </TouchableHighlight>
      </View>
      {error ? <ThemedText style={styles.errorText}>{error}</ThemedText> : null}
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
