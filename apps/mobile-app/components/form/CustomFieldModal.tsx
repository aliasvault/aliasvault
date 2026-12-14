import { fieldTypeLabelKey } from '@aliasvault/client/items/FieldTypeLabel';
import { CUSTOM_FIELD_TYPES, FieldTypes } from '@aliasvault/models/vault';
import { MenuView } from '@react-native-menu/menu';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { FieldType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet } from '@/components/common/TaskSheet';
import { FormField } from '@/components/form/FormField';
import { ThemedText } from '@/components/themed/ThemedText';
import { UiIcon } from '@/components/ui/UiIcon';

type CustomFieldModalProps = {
  isOpen: boolean;
  /** Existing field values when editing, omitted when adding a new field; with field type Section only the name is asked. */
  initialValues?: { label: string; fieldType: FieldType };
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
  onClose,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const isEditMode = initialValues !== undefined;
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

  const styles = StyleSheet.create({
    select: {
      alignItems: 'center',
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      flexDirection: 'row',
    },
    selectGroup: {
      marginTop: 12,
    },
    selectIcon: {
      marginRight: 10,
    },
    selectLabel: {
      color: colors.textMuted,
      fontSize: 12,
      marginBottom: 4,
    },
    selectText: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
      padding: 10,
    },
  });

  return (
    <TaskSheet
      isOpen={isOpen}
      onClose={onClose}
      title={isSection ? t('itemTypes.editSection') : t(isEditMode ? 'itemTypes.editCustomField' : 'itemTypes.addCustomField')}
      primaryAction={{ label: isEditMode ? t('common.save') : t('common.add'), onPress: handleSubmit, disabled: label.trim() === '' }}
      scrollable
      testID="custom-field-sheet"
    >
      <FormField
        label={t(isSection ? 'itemTypes.sectionName' : 'itemTypes.fieldLabel')}
        value={label}
        onChangeText={setLabel}
        onSubmitEditing={handleSubmit}
        placeholder={isSection ? undefined : t('itemTypes.enterFieldName')}
        returnKeyType="done"
        autoFocus
        // A new section's name is selected, so typing replaces the default name.
        selectTextOnFocus={isSection}
        testID="custom-field-label-input"
      />

      {!isSection && (
        <View style={styles.selectGroup}>
          <ThemedText style={styles.selectLabel}>{t('itemTypes.fieldType')}</ThemedText>
          <MenuView
            actions={CUSTOM_FIELD_TYPES.map(type => ({ id: type, title: t(fieldTypeLabelKey(type)), state: type === fieldType ? 'on' : 'off' }))}
            onPressAction={({ nativeEvent }) => setFieldType(nativeEvent.event as FieldType)}
          >
            <View style={styles.select} accessible accessibilityRole="button" accessibilityLabel={t('itemTypes.fieldType')} accessibilityValue={{ text: t(fieldTypeLabelKey(fieldType)) }} testID="custom-field-type-select">
              <ThemedText style={styles.selectText} numberOfLines={1}>{t(fieldTypeLabelKey(fieldType))}</ThemedText>
              <UiIcon name="chevron-down" size={16} color={colors.textMuted} style={styles.selectIcon} />
            </View>
          </MenuView>
        </View>
      )}
    </TaskSheet>
  );
};
