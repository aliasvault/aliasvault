import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';

import type { UiIconName } from '@aliasvault/models/icons';
import type { SystemFieldDefinition } from '@aliasvault/models/vault';
import { FieldCategories, getFieldLabelKey } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet, TaskSheetOptionList, useAfterTaskSheetDismiss, type TaskSheetOption } from '@/components/common/TaskSheet';
import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';

/**
 * Configuration for an optional section (not field-based).
 */
export type OptionalSection = {
  /** Unique key for this section */
  key: string;
  /** Whether this section is currently visible */
  isVisible: boolean;
  /** Callback to add/show this section */
  onAdd: () => void;
};

/**
 * Callbacks for adding fields.
 */
type AddFieldMenuCallbacks = {
  /** Callback when a system field is added */
  onAddSystemField: (fieldKey: string) => void;
};

type AddFieldMenuProps = {
  /**
   * Optional system fields for the current item type.
   * These are fields with ShowByDefault: false that can be added via the menu.
   */
  optionalSystemFields: SystemFieldDefinition[];
  /**
   * Field keys that are currently visible (either have a value or were manually added).
   */
  visibleFieldKeys: Set<string>;
  /**
   * Optional sections (like 2FA, Attachments) that are not field-based.
   */
  optionalSections: OptionalSection[];
  /**
   * Callbacks for adding fields.
   */
  callbacks: AddFieldMenuCallbacks;
};

/**
 * Get icon for a field category.
 */
const getFieldIcon = (category: string): UiIconName => {
  switch (category) {
    case FieldCategories.Notes:
      return 'document-text';
    case FieldCategories.Login:
      return 'key';
    case FieldCategories.Alias:
      return 'user';
    case FieldCategories.Card:
      return 'credit-card';
    default:
      return 'plus-sm';
  }
};

/**
 * Get icon for optional sections.
 */
const getSectionIcon = (key: string): UiIconName => {
  switch (key) {
    case '2fa':
      return 'lock-closed';
    case 'attachments':
      return 'paper-clip';
    case 'customFields':
      return 'collection';
    default:
      return 'plus-sm';
  }
};

/**
 * The "Add Field" button and its task sheet of the optional fields and sections that can still be added to the item.
 */
export const AddFieldMenu: React.FC<AddFieldMenuProps> = ({
  optionalSystemFields,
  visibleFieldKeys,
  optionalSections,
  callbacks,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [isOpen, setIsOpen] = useState(false);
  const { runAfterDismiss, onDismiss } = useAfterTaskSheetDismiss();

  /**
   * Close the sheet and run the picked action once it is gone: some open a sheet of their own (2FA, custom field).
   */
  const pick = useCallback((action: () => void): void => {
    runAfterDismiss(action);
    setIsOpen(false);
  }, [runAfterDismiss]);

  const styles = StyleSheet.create({
    addButton: {
      alignItems: 'center',
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderStyle: 'dashed',
      borderWidth: 2,
      flexDirection: 'row',
      justifyContent: 'center',
      paddingVertical: 9,
    },
    addButtonText: {
      color: colors.textMuted,
      fontWeight: '600',
      marginLeft: 6,
    },
  });

  /**
   * Build menu options based on optional system fields and sections.
   */
  const menuOptions = useMemo((): TaskSheetOption[] => {
    const options: TaskSheetOption[] = [];

    // Add optional system fields that are not currently visible
    optionalSystemFields.forEach(field => {
      if (!visibleFieldKeys.has(field.FieldKey)) {
        options.push({
          key: field.FieldKey,
          label: t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey }),
          icon: getFieldIcon(field.Category),
          onPress: (): void => pick(() => callbacks.onAddSystemField(field.FieldKey)),
          testID: `add-field-${field.FieldKey}`,
        });
      }
    });

    // Add optional sections that are not currently visible
    optionalSections.forEach(section => {
      if (!section.isVisible) {
        options.push({
          key: section.key,
          label: t(`common.${section.key === '2fa' ? 'twoFactorAuthentication' : section.key}`),
          icon: getSectionIcon(section.key),
          onPress: (): void => pick(section.onAdd),
          testID: `add-field-${section.key}`,
        });
      }
    });

    return options;
  }, [optionalSystemFields, visibleFieldKeys, optionalSections, t, callbacks, pick]);

  // Nothing left to add: no "Add Field" button at all, rather than one that opens an empty menu.
  if (menuOptions.length === 0) {
    return null;
  }

  return (
    <>
      <RobustPressable
        style={styles.addButton}
        onPress={() => setIsOpen(true)}
      >
        <MaterialIcons name="add" size={20} color={colors.textMuted} />
        <ThemedText style={styles.addButtonText}>
          {t('itemTypes.addField')}
        </ThemedText>
      </RobustPressable>

      <TaskSheet isOpen={isOpen} onClose={() => setIsOpen(false)} onDismiss={onDismiss} title={t('itemTypes.addField')} size="fit" scrollable testID="add-field-sheet">
        <TaskSheetOptionList options={menuOptions} />
      </TaskSheet>
    </>
  );
};
