import { fieldTypeLabelKey } from '@aliasvault/client/items/FieldTypeLabel';
import { CUSTOM_FIELD_TYPES, FieldTypes } from '@aliasvault/models/vault';
import { MenuView } from '@react-native-menu/menu';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { FieldType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet, TaskSheetSection } from '@/components/common/TaskSheet';
import { FormField } from '@/components/form/FormField';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

type FieldTypeSelectProps = {
  value: FieldType;
  onChange: (fieldType: FieldType) => void;
};

/**
 * The field type dropdown, styled like the form fields: a native menu with a checkmark on the current type.
 */
const FieldTypeSelect: React.FC<FieldTypeSelectProps> = ({ value, onChange }) => {
  const { t } = useTranslation();
  const colors = useColors();

  const styles = StyleSheet.create({
    container: {
      marginTop: 12,
    },
    icon: {
      marginRight: 10,
    },
    label: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: 4,
    },
    select: {
      alignItems: 'center',
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      flexDirection: 'row',
    },
    text: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      padding: 10,
    },
  });

  return (
    <View style={styles.container}>
      <ThemedText style={styles.label}>{t('itemTypes.fieldType')}</ThemedText>
      <MenuView
        actions={CUSTOM_FIELD_TYPES.map(type => ({ id: type, title: t(fieldTypeLabelKey(type)), state: type === value ? 'on' : 'off' }))}
        onPressAction={({ nativeEvent }) => onChange(nativeEvent.event as FieldType)}
      >
        <View style={styles.select} accessible accessibilityRole="button" accessibilityLabel={t('itemTypes.fieldType')} accessibilityValue={{ text: t(fieldTypeLabelKey(value)) }} testID="custom-field-type-select">
          <ThemedText style={styles.text} numberOfLines={1}>{t(fieldTypeLabelKey(value))}</ThemedText>
          <UiIcon name="chevron-down" size={16} color={colors.textMuted} style={styles.icon} />
        </View>
      </MenuView>
    </View>
  );
};

type CustomFieldModalProps = {
  isOpen: boolean;
  /** Existing field values when editing, omitted when adding a new field; with field type Section only the name is asked. */
  initialValues?: { label: string; fieldType: FieldType };
  /** Whether `initialValues` are those of a new section, which is added instead of saved. */
  isNew?: boolean;
  onClose: () => void;
  onSubmit: (label: string, fieldType: FieldType) => void;
};

/**
 * Task sheet for adding and editing a custom field: its label and its type, picked from a native menu that stays above the
 * keyboard. An existing field is edited through the same form that created it; a section only has a name.
 */
export const CustomFieldModal: React.FC<CustomFieldModalProps> = ({
  isOpen,
  initialValues,
  isNew = false,
  onClose,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const isEditMode = initialValues !== undefined && !isNew;
  const isSection = initialValues?.fieldType === FieldTypes.Section;
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<FieldType>(FieldTypes.Text);

  /**
   * Reset the form to the field being edited (or to defaults) whenever the sheet opens.
   */
  useLayoutEffect(() => {
    if (isOpen) {
      setLabel(initialValues?.label ?? '');
      setFieldType(initialValues?.fieldType ?? FieldTypes.Text);
    }
  }, [isOpen, initialValues]);

  /**
   * Submit the form and close the sheet.
   */
  const handleSubmit = useCallback((): void => {
    if (!label.trim()) {
      return;
    }

    onSubmit(label.trim(), fieldType);
    onClose();
  }, [label, fieldType, onSubmit, onClose]);

  return (
    <TaskSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t(isSection ? (isEditMode ? 'itemTypes.editSection' : 'itemTypes.addSection') : (isEditMode ? 'itemTypes.editCustomField' : 'itemTypes.addCustomField'))}
      primaryAction={{ label: isEditMode ? t('common.save') : t('common.add'), onPress: handleSubmit, disabled: label.trim() === '' }}
      scrollable
      testID="custom-field-sheet"
    >
      <TaskSheetSection>
        <FormField
          label={t(isSection ? 'itemTypes.sectionName' : 'itemTypes.fieldLabel')}
          value={label}
          onChangeText={setLabel}
          onSubmitEditing={handleSubmit}
          placeholder={isSection ? undefined : t('itemTypes.enterFieldName')}
          returnKeyType="done"
          autoCapitalize="words"
          autoFocus
          selectTextOnFocus={isSection}
          testID="custom-field-label-input"
        />

        {!isSection && <FieldTypeSelect value={fieldType} onChange={setFieldType} />}
      </TaskSheetSection>
    </TaskSheet>
  );
};
