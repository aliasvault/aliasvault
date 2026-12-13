import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, StyleSheet, TouchableHighlight, Platform } from 'react-native';
import ContextMenu from 'react-native-context-menu-view';
import DraggableFlatList, {
  type DragEndParams,
  RenderItemParams,
} from 'react-native-draggable-flatlist';

import type { FieldType } from '@aliasvault/models/vault';
import { FieldTypes, isSectionField } from '@aliasvault/models/vault';
import { applyCustomFieldDrag, sectionBlockRange } from '@aliasvault/client/items/CustomFieldSections';
import { checkboxValue, isCheckboxChecked } from '@aliasvault/client/items/fieldRules/CheckboxRules';
import { fieldErrorMessage, type FieldErrors } from '@aliasvault/client/items/fieldRules/FieldValidation';
import { HapticsUtility } from '@/utils/HapticsUtility';

import { useColors } from '@/hooks/useColorScheme';

import { useDialog } from '@/context/DialogContext';

import { ThemedText } from '@/components/themed/ThemedText';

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

type CustomFieldItemProps = {
  field: CustomFieldDefinition;
  value: string;
  error?: string;
  onValueChange: (value: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  drag: () => void;
};

/**
 * Individual custom field item
 */
const CustomFieldItem: React.FC<CustomFieldItemProps> = ({
  field,
  value,
  error,
  onValueChange,
  onEdit,
  onDelete,
  drag,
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
      {/* Label row with inline, right-aligned drag handle */}
      <View style={styles.labelContainer}>
        <CustomFieldLabel
          label={field.label}
          onEdit={onEdit}
          onDelete={onDelete}
          drag={drag}
          checkbox={isCheckbox ? { checked, onToggle: toggleCheckbox } : undefined}
        />
      </View>
      {/* Input field */}
      {renderFieldInput()}
    </View>
  );
};

type CustomFieldSectionHeaderProps = {
  label: string;
  onEdit: () => void;
  onDelete: () => void;
  /** The entries of the dashed "+" menu, like the other form sections have, with their iOS SF Symbol and Android drawable. */
  addMenu: { title: string; iosIcon: string; androidIcon: string; onPress: () => void }[];
  drag: () => void;
};

/**
 * The header of a section's card: its name with edit and delete buttons, then the drag handle and the "+" menu.
 */
const CustomFieldSectionHeader: React.FC<CustomFieldSectionHeaderProps> = ({ label, onEdit, onDelete, addMenu, drag }) => {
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
      marginLeft: 4,
      width: 28,
    },
    button: {
      borderRadius: 4,
      marginLeft: 4,
      padding: 2,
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
      <TouchableHighlight style={headerStyles.button} onPress={onEdit} underlayColor={colors.accentBackground}>
        <MaterialIcons name="edit" size={16} color={colors.textMuted} />
      </TouchableHighlight>
      <TouchableHighlight style={headerStyles.button} onPress={onDelete} underlayColor={colors.accentBackground}>
        <MaterialIcons name="delete" size={16} color={colors.destructive} />
      </TouchableHighlight>
      <View style={headerStyles.trailing}>
        <TouchableHighlight style={headerStyles.button} onPressIn={drag} underlayColor={colors.accentBackground}>
          <MaterialIcons name="drag-indicator" size={18} color={colors.textMuted} />
        </TouchableHighlight>
        <ContextMenu dropdownMenuMode actions={addMenu.map(entry => ({ title: entry.title, ...(Platform.OS === 'ios' ? { systemIcon: entry.iosIcon } : { icon: entry.androidIcon }) }))} onPress={(event) => addMenu[event.nativeEvent.index]?.onPress()}>
          <View style={headerStyles.addButton} accessible accessibilityRole="button" accessibilityLabel={t('itemTypes.addField')}>
            <MaterialIcons name="add" size={18} color={colors.textMuted} />
          </View>
        </ContextMenu>
      </View>
    </View>
  );
};

type DraggableCustomFieldsListProps = {
  customFields: CustomFieldDefinition[];
  fieldValues: Record<string, string | string[]>;
  fieldErrors: FieldErrors;
  onFieldsReorder: (reorderedFields: CustomFieldDefinition[]) => void;
  onFieldValueChange: (tempId: string, value: string) => void;
  onFieldUpdate: (tempId: string, label: string, fieldType: FieldType) => void;
  onFieldDelete: (tempId: string) => void;
  /** Adds a field at the end of the section with this id. */
  onFieldAddToSection: (sectionId: string, label: string, fieldType: FieldType) => void;
  /** The section the add field dialog is open for; the item form opens it right after adding the first section. */
  addingTo: string | null;
  onAddingToChange: (sectionId: string | null) => void;
  /** The section the rename dialog is open for; the item form opens it right after adding a further section. */
  renaming: string | null;
  onRenamingChange: (sectionId: string | null) => void;
  /** Adds a section right after the given one. */
  onSectionAdd: (afterSectionId: string) => void;
};

/**
 * The custom fields editor, the same as the web app's: a card per section (every custom field is in one), whose "+" menu
 * adds a field to it or a section after it; deleting a section deletes its fields too.
 *
 * The cards are drawn by the rows of one react-native-draggable-flatlist, each row painted as a slice of its card, since
 * the library cannot drag between lists: a field can still be dragged into any section.
 */
export const DraggableCustomFieldsList: React.FC<DraggableCustomFieldsListProps> = ({
  customFields,
  fieldValues,
  fieldErrors,
  onFieldsReorder,
  onFieldValueChange,
  onFieldUpdate,
  onFieldDelete,
  onFieldAddToSection,
  addingTo,
  onAddingToChange,
  renaming,
  onRenamingChange,
  onSectionAdd,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { showConfirm } = useDialog();
  // The field being edited stays set while the edit dialog closes, so its title does not change during the close animation.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const editingField = editingId ? customFields.find((f) => f.tempId === editingId) : undefined;
  const editingValues = useMemo(
    () => editingField ? { label: editingField.label, fieldType: editingField.fieldType } : undefined,
    [editingField]
  );
  const renamingLabel = renaming ? customFields.find((f) => f.tempId === renaming)?.label : undefined;
  // Always set, so the rename dialog keeps its "Save" button while it closes.
  const renamingValues = useMemo(() => ({ label: renamingLabel ?? '', fieldType: FieldTypes.Section }), [renamingLabel]);

  /**
   * Open the edit dialog of a field or section.
   */
  const openEdit = useCallback((tempId: string) => {
    setEditingId(tempId);
    setIsEditOpen(true);
  }, []);

  /**
   * Handle drag begin
   */
  const handleDragBegin = useCallback(() => {
    HapticsUtility.impact(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  /**
   * Apply the drop to the list as it was before the drag, so a dragged section takes its fields along.
   */
  const handleDragEnd = useCallback(({ from, to }: DragEndParams<CustomFieldDefinition>) => {
    if (from === to) {
      return;
    }
    onFieldsReorder(applyCustomFieldDrag(customFields, from, to, isSectionDefinition));
  }, [customFields, onFieldsReorder]);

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

  // The card slices, colored like FormSection: a section title starts a card, the row before the next one ends it.
  const cardStyles = useMemo(() => StyleSheet.create({
    cardEnd: {
      borderBottomLeftRadius: 8,
      borderBottomRightRadius: 8,
      paddingBottom: 16,
    },
    cardGap: {
      marginTop: 24,
    },
    cardStart: {
      borderTopLeftRadius: 8,
      borderTopRightRadius: 8,
      paddingTop: 16,
    },
    rowGap: {
      paddingBottom: 12,
    },
    slice: {
      backgroundColor: colors.accentBackground,
      paddingHorizontal: 16,
    },
  }), [colors.accentBackground]);

  /**
   * Render each draggable item as a slice of its section's card.
   */
  const renderItem = useCallback(({ item, drag, getIndex }: RenderItemParams<CustomFieldDefinition>) => {
    const index = getIndex() ?? customFields.indexOf(item);
    const next = customFields[index + 1];
    const startsCard = isSectionDefinition(item);
    const endsCard = next === undefined || isSectionDefinition(next);
    const sliceStyle = [cardStyles.slice, startsCard && cardStyles.cardStart, startsCard && index > 0 && cardStyles.cardGap, endsCard ? cardStyles.cardEnd : cardStyles.rowGap];

    return (
      <View style={sliceStyle}>
        {startsCard ? (
          <CustomFieldSectionHeader
            label={item.label}
            onEdit={() => onRenamingChange(item.tempId)}
            onDelete={() => deleteSection(index)}
            addMenu={[
              { title: t('itemTypes.addField'), iosIcon: 'plus', androidIcon: 'ic_ui_plus', onPress: (): void => onAddingToChange(item.tempId) },
              { title: t('itemTypes.addSection'), iosIcon: 'rectangle.stack.badge.plus', androidIcon: 'ic_ui_view_grid_add', onPress: (): void => onSectionAdd(item.tempId) },
            ]}
            drag={drag}
          />
        ) : (
          <CustomFieldItem
            field={item}
            value={(fieldValues[item.tempId] as string) || ''}
            error={fieldErrorMessage(fieldErrors, item.tempId, fieldValues[item.tempId])}
            onValueChange={(value) => onFieldValueChange(item.tempId, value)}
            onEdit={() => openEdit(item.tempId)}
            onDelete={() => onFieldDelete(item.tempId)}
            drag={drag}
          />
        )}
      </View>
    );
  }, [customFields, cardStyles, fieldValues, fieldErrors, onFieldValueChange, onFieldDelete, openEdit, onAddingToChange, onRenamingChange, onSectionAdd, deleteSection, t]);

  /**
   * Key extractor for FlatList
   */
  const keyExtractor = useCallback((item: CustomFieldDefinition) => item.tempId, []);

  if (customFields.length === 0) {
    return null;
  }

  return (
    <>
      <View style={styles.container}>
        <DraggableFlatList
          data={customFields}
          onDragBegin={handleDragBegin}
          onDragEnd={handleDragEnd}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          scrollEnabled={false}
        />
      </View>

      <CustomFieldModal
        isOpen={isEditOpen && editingField !== undefined}
        initialValues={editingValues}
        onClose={() => setIsEditOpen(false)}
        onSubmit={(label, fieldType) => editingId && onFieldUpdate(editingId, label, fieldType)}
      />

      <CustomFieldModal
        isOpen={renamingLabel !== undefined}
        initialValues={renamingValues}
        onClose={() => onRenamingChange(null)}
        onSubmit={(label) => renaming && onFieldUpdate(renaming, label, FieldTypes.Section)}
      />

      <CustomFieldModal
        isOpen={addingTo !== null}
        onClose={() => onAddingToChange(null)}
        onSubmit={(label, fieldType) => addingTo && onFieldAddToSection(addingTo, label, fieldType)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 24,
  },
  labelContainer: {
    marginBottom: 4,
  },
});
