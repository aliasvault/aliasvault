import { insertSectionCopy, sectionBlockRange, stepCustomField } from '@aliasvault/client/items/CustomFieldSections';
import { checkboxValue, isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import { fieldErrorMessage, type FieldErrors } from '@aliasvault/client/items/fieldRules/FieldValidation';
import { FieldTypes, groupBySection, isSectionField } from '@aliasvault/models/vault';
import { MaterialIcons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';
import ContextMenu from 'react-native-context-menu-view';

import type { FieldType } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { useDialog } from '@/context/DialogContext';

import { AdvancedPasswordField } from './AdvancedPasswordField';
import { CustomFieldLabel } from './CustomFieldLabel';
import { CustomFieldModal } from './CustomFieldModal';
import { DateField } from './DateField';
import { FormField } from './FormField';
import { HiddenField } from './HiddenField';
import { ResizableTextArea } from './ResizableTextArea';

/**
 * A custom field on the item form; the list order is the display order.
 */
export type CustomFieldDefinition = {
  tempId: string;
  label: string;
  fieldType: FieldType;
  isHidden: boolean;
};

/**
 * Whether a custom field definition is a section header.
 */
export const isSectionDefinition = (field: CustomFieldDefinition): boolean => isSectionField({ FieldType: field.fieldType });

/**
 * An entry of a native dropdown menu, with its iOS SF Symbol and Android drawable (generated from core/assets/icons).
 */
type MenuEntry = { title: string; iosIcon: string; androidIcon: string; onPress: () => void; destructive?: boolean; disabled?: boolean };

type DropdownButtonProps = {
  entries: MenuEntry[];
  accessibilityLabel: string;
  children: React.ReactNode;
  style?: React.ComponentProps<typeof ContextMenu>['style'];
};

/**
 * A button that opens a native dropdown menu.
 */
const DropdownButton: React.FC<DropdownButtonProps> = ({ entries, accessibilityLabel, children, style }) => (
  <ContextMenu
    dropdownMenuMode
    // Android reads a flag whenever its key is present, so a flag is only set when true.
    actions={entries.map(entry => ({ title: entry.title, ...(entry.destructive && { destructive: true }), ...(entry.disabled && { disabled: true }), ...(Platform.OS === 'ios' ? { systemIcon: entry.iosIcon } : { icon: entry.androidIcon }) }))}
    onPress={(event) => entries[event.nativeEvent.index]?.onPress()}
    style={style}
  >
    <View accessible accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  </ContextMenu>
);

type CustomFieldMenuProps = {
  onEdit: () => void;
  onDuplicate?: () => void;
  onDelete: () => void;
  /** Moves the field or section one step; null when it cannot go that way. */
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  /** Pulls the button into the rows above and below, so a short label row keeps its height. */
  compact?: boolean;
};

/**
 * The "more" menu of a field or section: edit, duplicate (a section), move up or down, and delete.
 */
const CustomFieldMenu: React.FC<CustomFieldMenuProps> = ({ onEdit, onDuplicate, onDelete, onMoveUp, onMoveDown, compact }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const entries: MenuEntry[] = [
    { title: t('common.edit'), iosIcon: 'pencil', androidIcon: 'ic_ui_pencil_alt', onPress: onEdit },
    ...(onDuplicate ? [{ title: t('common.duplicate'), iosIcon: 'plus.square.on.square', androidIcon: 'ic_ui_document_duplicate', onPress: onDuplicate }] : []),
    { title: t('common.moveUp'), iosIcon: 'arrow.up', androidIcon: 'ic_ui_arrow_narrow_up', onPress: (): void => onMoveUp?.(), disabled: onMoveUp === null },
    { title: t('common.moveDown'), iosIcon: 'arrow.down', androidIcon: 'ic_ui_arrow_narrow_down', onPress: (): void => onMoveDown?.(), disabled: onMoveDown === null },
    { title: t('common.delete'), iosIcon: 'trash', androidIcon: 'ic_ui_trash', onPress: onDelete, destructive: true },
  ];

  return (
    <DropdownButton entries={entries} accessibilityLabel={t('common.moreOptions')} style={compact ? styles.compactButton : undefined}>
      <View style={styles.menuButton}>
        <MaterialIcons name={Platform.OS === 'ios' ? 'more-horiz' : 'more-vert'} size={20} color={colors.textMuted} />
      </View>
    </DropdownButton>
  );
};

type CustomFieldItemProps = {
  field: CustomFieldDefinition;
  value: string;
  error?: string;
  onValueChange: (value: string) => void;
  /** The menu at the end of the label row. */
  menu: React.ReactNode;
};

/**
 * Individual custom field item
 */
const CustomFieldItem: React.FC<CustomFieldItemProps> = ({
  field,
  value,
  error,
  onValueChange,
  menu,
}) => {
  const isCheckbox = field.fieldType === FieldTypes.Checkbox;
  const checked = isCheckboxChecked(value);

  /**
   * Flip a checkbox field.
   */
  const toggleCheckbox = (): void => onValueChange(checkboxValue(!checked));

  /**
   * Renders the appropriate input field based on field type
   */
  const renderFieldInput = (): React.ReactNode => {
    if (field.fieldType === FieldTypes.TextArea) {
      return (
        <ResizableTextArea
          value={value}
          onChangeText={onValueChange}
          label=""
        />
      );
    }

    if (field.fieldType === FieldTypes.Password) {
      return (
        <AdvancedPasswordField
          value={value}
          onChangeText={onValueChange}
          label=""
        />
      );
    }

    if (field.fieldType === FieldTypes.Date) {
      return <DateField label="" value={value} onChange={onValueChange} error={error} />;
    }

    // A checkbox gets no input below its label: the box sits in the label row itself (see CustomFieldLabel).
    if (isCheckbox) {
      return null;
    }

    if (field.isHidden || field.fieldType === FieldTypes.Hidden) {
      return (
        <HiddenField
          value={value}
          onChangeText={onValueChange}
          label=""
        />
      );
    }

    return (
      <FormField
        value={value}
        onChangeText={onValueChange}
        label=""
      />
    );
  };

  return (
    <View>
      <View style={styles.labelContainer}>
        <CustomFieldLabel
          label={field.label}
          trailing={menu}
          checkbox={isCheckbox ? { checked, onToggle: toggleCheckbox } : undefined}
        />
      </View>
      {renderFieldInput()}
    </View>
  );
};

type CustomFieldSectionHeaderProps = {
  label: string;
  onAdd?: () => void;
  /** The section's "more" menu, right-aligned with the ones of its fields. */
  menu: React.ReactNode;
};

/**
 * The header of a section's card: its name, then the "+" and the "more" menu.
 */
const CustomFieldSectionHeader: React.FC<CustomFieldSectionHeaderProps> = ({ label, onAdd, menu }) => {
  const { t } = useTranslation();
  const colors = useColors();

  const headerStyles = StyleSheet.create({
    addButton: {
      alignItems: 'center',
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderStyle: 'dashed',
      borderWidth: 1,
      height: 28,
      justifyContent: 'center',
      marginRight: 4,
      width: 28,
    },
    container: {
      alignItems: 'center',
      flexDirection: 'row',
    },
    title: {
      color: colors.text,
      flexShrink: 1,
      fontSize: 18,
      fontWeight: '600',
    },
    trailing: {
      alignItems: 'center',
      flexDirection: 'row',
      marginLeft: 'auto',
    },
  });

  return (
    <View style={headerStyles.container}>
      <ThemedText style={headerStyles.title} numberOfLines={1}>{label}</ThemedText>
      <View style={headerStyles.trailing}>
        {onAdd && (
          <RobustPressable onPress={onAdd} accessibilityLabel={t('itemTypes.addField')} style={headerStyles.addButton}>
            <MaterialIcons name="add" size={18} color={colors.textMuted} />
          </RobustPressable>
        )}
        {menu}
      </View>
    </View>
  );
};

type CustomFieldsListProps = {
  customFields: CustomFieldDefinition[];
  fieldValues: Record<string, string | string[]>;
  fieldErrors: FieldErrors;
  onFieldsReorder: (reorderedFields: CustomFieldDefinition[]) => void;
  onFieldValueChange: (tempId: string, value: string) => void;
  onFieldUpdate: (tempId: string, label: string, fieldType: FieldType) => void;
  onFieldDelete: (tempId: string) => void;
  /** Adds a field at the end of the section with this id. */
  onFieldAddToSection: (sectionId: string, label: string, fieldType: FieldType) => void;
};

/**
 * The custom fields editor.
 */
export const CustomFieldsList: React.FC<CustomFieldsListProps> = ({
  customFields,
  fieldValues,
  fieldErrors,
  onFieldsReorder,
  onFieldValueChange,
  onFieldUpdate,
  onFieldDelete,
  onFieldAddToSection,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { showConfirm } = useDialog();
  const [addingTo, setAddingTo] = useState<string | null>(null);
  // The field being edited stays set while the edit dialog closes, so its title does not change during the close animation.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const editingField = editingId ? customFields.find((f) => f.tempId === editingId) : undefined;
  const editingValues = useMemo(
    () => editingField ? { label: editingField.label, fieldType: editingField.fieldType } : undefined,
    [editingField]
  );
  /*
   * The section the name dialog is for: to rename it, or to add a copy of it under the name given. It stays set while the
   * dialog closes, so the dialog keeps its title and button during the close animation.
   */
  const [namingSection, setNamingSection] = useState<{ id: string; isCopy: boolean } | null>(null);
  const [isNamingOpen, setIsNamingOpen] = useState(false);
  const namingLabel = namingSection ? customFields.find((f) => f.tempId === namingSection.id)?.label : undefined;
  const namingValues = useMemo(() => ({ label: namingLabel ?? '', fieldType: FieldTypes.Section }), [namingLabel]);

  /**
   * Open the name dialog of a section, to rename it or to name a copy of it.
   */
  const openNaming = useCallback((id: string, isCopy: boolean) => {
    setNamingSection({ id, isCopy });
    setIsNamingOpen(true);
  }, []);

  /**
   * Open the edit dialog of a field.
   */
  const openEdit = useCallback((tempId: string) => {
    setEditingId(tempId);
    setIsEditOpen(true);
  }, []);

  /**
   * Delete a section with its fields: at once when it is empty, else after the user confirms.
   */
  const deleteSection = useCallback((index: number) => {
    const [start, end] = sectionBlockRange(customFields, index, isSectionDefinition);
    const section = customFields[start];
    const fields = customFields.slice(start + 1, end);
    if (fields.length === 0) {
      onFieldDelete(section.tempId);
      return;
    }
    showConfirm(t('itemTypes.deleteSectionTitle', { name: section.label }), t('itemTypes.deleteSectionDescription'), t('common.delete'), () => {
      [section, ...fields].forEach((field) => onFieldDelete(field.tempId));
    }, { confirmStyle: 'destructive' });
  }, [customFields, onFieldDelete, showConfirm, t]);

  /**
   * Add a copy of the section with this id and its fields right after it, named `name`. The copies get new ids, so they start
   * without values.
   */
  const duplicateSection = useCallback((id: string, name: string) => {
    const index = customFields.findIndex((f) => f.tempId === id);
    onFieldsReorder(insertSectionCopy(customFields, index, (field) => (field.tempId === id
      ? { ...field, tempId: crypto.randomUUID(), label: name }
      : { ...field, tempId: crypto.randomUUID() }), isSectionDefinition));
  }, [customFields, onFieldsReorder]);

  const cardStyle = useMemo(() => [styles.card, { backgroundColor: colors.accentBackground }], [colors.accentBackground]);
  const emptyButtonStyle = useMemo(() => [styles.emptyButton, { borderColor: colors.accentBorder }], [colors.accentBorder]);

  if (customFields.length === 0) {
    return null;
  }

  /**
   * The menu of the field or section at `index`, with the moves it can make; `onDuplicate` is for a section.
   */
  const renderMenu = (index: number, onEdit: () => void, onDelete: () => void, onDuplicate?: () => void): React.ReactNode => {
    const up = stepCustomField(customFields, index, -1, isSectionDefinition);
    const down = stepCustomField(customFields, index, 1, isSectionDefinition);
    return (
      <CustomFieldMenu
        compact={!isSectionDefinition(customFields[index])}
        onEdit={onEdit}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        onMoveUp={up && ((): void => onFieldsReorder(up))}
        onMoveDown={down && ((): void => onFieldsReorder(down))}
      />
    );
  };

  return (
    <>
      {groupBySection(customFields, isSectionDefinition).map((group) => {
        const section = group.Section;
        if (!section) {
          // Every custom field is in a section, so the group above the first section is empty.
          return null;
        }
        const sectionIndex = customFields.indexOf(section);

        return (
          <View key={section.tempId} style={cardStyle}>
            <CustomFieldSectionHeader
              label={section.label}
              onAdd={group.Fields.length > 0 ? (): void => setAddingTo(section.tempId) : undefined}
              menu={renderMenu(sectionIndex, () => openNaming(section.tempId, false), () => deleteSection(sectionIndex), () => openNaming(section.tempId, true))}
            />
            {group.Fields.map((field) => (
              <View key={field.tempId} style={styles.row}>
                <CustomFieldItem
                  field={field}
                  value={(fieldValues[field.tempId] as string) || ''}
                  error={fieldErrorMessage(fieldErrors, field.tempId, fieldValues[field.tempId])}
                  onValueChange={(value) => onFieldValueChange(field.tempId, value)}
                  menu={renderMenu(customFields.indexOf(field), () => openEdit(field.tempId), () => onFieldDelete(field.tempId))}
                />
              </View>
            ))}
            {group.Fields.length === 0 && (
              <RobustPressable onPress={() => setAddingTo(section.tempId)} style={emptyButtonStyle}>
                <MaterialIcons name="add" size={18} color={colors.textMuted} />
                <ThemedText style={[styles.emptyButtonText, { color: colors.textMuted }]}>{t('itemTypes.addCustomField')}</ThemedText>
              </RobustPressable>
            )}
          </View>
        );
      })}

      <CustomFieldModal
        isOpen={isEditOpen && editingField !== undefined}
        initialValues={editingValues}
        onClose={() => setIsEditOpen(false)}
        onSubmit={(label, fieldType) => editingId && onFieldUpdate(editingId, label, fieldType)}
      />

      <CustomFieldModal
        isOpen={isNamingOpen && namingLabel !== undefined}
        initialValues={namingValues}
        isNew={namingSection?.isCopy}
        onClose={() => setIsNamingOpen(false)}
        onSubmit={(label) => namingSection && (namingSection.isCopy ? duplicateSection(namingSection.id, label) : onFieldUpdate(namingSection.id, label, FieldTypes.Section))}
      />

      <CustomFieldModal
        isOpen={addingTo !== null}
        onClose={() => setAddingTo(null)}
        onSubmit={(label, fieldType) => addingTo && onFieldAddToSection(addingTo, label, fieldType)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 8,
    marginBottom: 24,
    padding: 16,
  },
  compactButton: {
    marginVertical: -6,
  },
  emptyButton: {
    alignItems: 'center',
    borderRadius: 8,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 6,
  },
  emptyButtonText: {
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  labelContainer: {
    marginBottom: 4,
  },
  menuButton: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  row: {
    marginTop: 12,
  },
});
