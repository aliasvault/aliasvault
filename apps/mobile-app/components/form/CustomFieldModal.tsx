import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  type TextInputInstance,
} from 'react-native';

import type { FieldType } from '@aliasvault/models/vault';
import { FieldTypes } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { ModalWrapper } from '@/components/common/ModalWrapper';

/**
 * Available field types for custom fields.
 */
const FIELD_TYPE_OPTIONS: { value: FieldType; labelKey: string }[] = [
  { value: FieldTypes.Text, labelKey: 'itemTypes.fieldTypes.text' },
  { value: FieldTypes.Password, labelKey: 'itemTypes.fieldTypes.password' },
  { value: FieldTypes.Hidden, labelKey: 'itemTypes.fieldTypes.hidden' },
  { value: FieldTypes.TextArea, labelKey: 'itemTypes.fieldTypes.textArea' },
  { value: FieldTypes.URL, labelKey: 'itemTypes.fieldTypes.url' },
  { value: FieldTypes.Email, labelKey: 'itemTypes.fieldTypes.email' },
  { value: FieldTypes.Phone, labelKey: 'itemTypes.fieldTypes.phone' },
  { value: FieldTypes.Number, labelKey: 'itemTypes.fieldTypes.number' },
  { value: FieldTypes.Date, labelKey: 'itemTypes.fieldTypes.date' },
  { value: FieldTypes.Checkbox, labelKey: 'itemTypes.fieldTypes.checkbox' },
];

type CustomFieldModalProps = {
  isOpen: boolean;
  /** Existing field values when editing, omitted when adding a new field; with field type Section only the name is asked. */
  initialValues?: { label: string; fieldType: FieldType };
  onClose: () => void;
  onSubmit: (label: string, fieldType: FieldType) => void;
};

/**
 * Modal for creating and editing a custom field. Both the label and the field
 * type can be changed, so an existing field is edited through the same form
 * that created it. A section only has a name.
 */
export const CustomFieldModal: React.FC<CustomFieldModalProps> = ({
  isOpen,
  initialValues,
  onClose,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const isEditMode = initialValues !== undefined;
  const isSection = initialValues?.fieldType === FieldTypes.Section;
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<FieldType>(FieldTypes.Text);
  const inputRef = useRef<TextInputInstance>(null);

  /**
   * Reset the form to the field being edited (or to defaults) whenever the modal opens.
   */
  useLayoutEffect(() => {
    if (isOpen) {
      setLabel(initialValues?.label ?? '');
      setFieldType(initialValues?.fieldType ?? FieldTypes.Text);
    }
  }, [isOpen, initialValues]);

  // Focus a section's name once the modal shows it, selected (selectTextOnFocus), so typing replaces it.
  useEffect(() => {
    if (!isOpen || !isSection) {
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 300);
    return (): void => clearTimeout(timer);
  }, [isOpen, isSection]);

  /**
   * Submit the form and close the modal.
   */
  const handleSubmit = useCallback((): void => {
    if (!label.trim()) {
      return;
    }

    onSubmit(label.trim(), fieldType);
    onClose();
  }, [label, fieldType, onSubmit, onClose]);

  const styles = StyleSheet.create({
    buttons: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 16,
    },
    button: {
      alignItems: 'center',
      borderRadius: 8,
      flex: 1,
      paddingVertical: 12,
    },
    buttonPrimary: {
      backgroundColor: colors.primary,
    },
    buttonSecondary: {
      backgroundColor: colors.modalSurfaceRaised,
      borderColor: colors.accentBorder,
      borderWidth: 1,
    },
    buttonText: {
      fontWeight: '600',
    },
    buttonTextPrimary: {
      color: colors.primarySurfaceText,
    },
    buttonTextSecondary: {
      color: colors.text,
    },
    input: {
      backgroundColor: colors.modalSurfaceRaised,
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderWidth: 1,
      color: colors.text,
      fontSize: 16,
      marginBottom: 16,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    inputLabel: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
      marginBottom: 8,
    },
    fieldTypeChip: {
      backgroundColor: colors.modalSurfaceRaised,
      borderColor: colors.accentBorder,
      borderRadius: 16,
      borderWidth: 1,
      marginRight: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    fieldTypeChipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    fieldTypeChipText: {
      color: colors.text,
      fontSize: 14,
    },
    fieldTypeChipTextSelected: {
      color: colors.primarySurfaceText,
    },
    fieldTypeContainer: {
      flexDirection: 'row',
      paddingBottom: 16,
    },
    fieldTypeScrollView: {
      marginBottom: 0,
    },
  });

  return (
    <ModalWrapper
      isOpen={isOpen}
      onClose={onClose}
      title={isSection ? t('itemTypes.editSection') : t(isEditMode ? 'itemTypes.editCustomField' : 'itemTypes.addCustomField')}
      keyboardAvoiding
      showHeaderBorder={false}
      showFooterBorder={false}
    >
      <ThemedText style={styles.inputLabel}>
        {t(isSection ? 'itemTypes.sectionName' : 'itemTypes.fieldLabel')}
      </ThemedText>
      <TextInput
        ref={inputRef}
        style={styles.input}
        value={label}
        onChangeText={setLabel}
        onSubmitEditing={handleSubmit}
        placeholder={isSection ? undefined : t('itemTypes.enterFieldName')}
        placeholderTextColor={colors.secondary}
        returnKeyType="done"
        autoFocus={!isEditMode && !isSection}
        selectTextOnFocus={isSection}
      />

      {!isSection && (
        <>
          <ThemedText style={styles.inputLabel}>
            {t('itemTypes.fieldType')}
          </ThemedText>
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            style={styles.fieldTypeScrollView}
            contentContainerStyle={styles.fieldTypeContainer}
          >
            {FIELD_TYPE_OPTIONS.map(option => (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.fieldTypeChip,
                  fieldType === option.value && styles.fieldTypeChipSelected,
                ]}
                onPress={() => setFieldType(option.value)}
                activeOpacity={0.7}
              >
                <ThemedText
                  style={[
                    styles.fieldTypeChipText,
                    fieldType === option.value && styles.fieldTypeChipTextSelected,
                  ]}
                >
                  {t(option.labelKey)}
                </ThemedText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}

      <View style={styles.buttons}>
        <TouchableOpacity
          style={[styles.button, styles.buttonSecondary]}
          onPress={onClose}
          activeOpacity={0.7}
        >
          <ThemedText style={[styles.buttonText, styles.buttonTextSecondary]}>
            {t('common.cancel')}
          </ThemedText>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.button,
            styles.buttonPrimary,
            !label.trim() && { opacity: 0.5 },
          ]}
          onPress={handleSubmit}
          disabled={!label.trim()}
          activeOpacity={0.7}
        >
          <ThemedText style={[styles.buttonText, styles.buttonTextPrimary]}>
            {isEditMode ? t('common.save') : t('common.add')}
          </ThemedText>
        </TouchableOpacity>
      </View>
    </ModalWrapper>
  );
};
