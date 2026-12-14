import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState, useMemo, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import type { UiIconName } from '@aliasvault/models/icons';
import type { SystemFieldDefinition } from '@aliasvault/models/vault';
import { FieldCategories, getFieldLabelKey } from '@aliasvault/models/vault';

import { useColors } from '@/hooks/useColorScheme';

import { TaskSheet, taskSheetRaisedColor } from '@/components/common/TaskSheet';
import { ThemedText } from '@/components/themed/ThemedText';
import { RobustPressable } from '@/components/ui/RobustPressable';
import { UiIcon } from '@/components/ui/UiIcon';

const isIos = Platform.OS === 'ios';

/** Time an iOS sheet takes to slide away; a picked action that opens a modal of its own (2FA, custom field) waits for it. */
const IOS_SHEET_DISMISS_DELAY_MS = 400;

/** Left edge of the option text, where the separators start. */
const TEXT_INSET = 16 + 22 + 16;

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
 * Menu option for internal use.
 */
type MenuOption = {
  key: string;
  label: string;
  icon: UiIconName;
  action: () => void;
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
  const pickedActionRef = useRef<(() => void) | null>(null);

  /**
   * Close the sheet and keep the picked action until it is gone.
   */
  const pick = useCallback((action: () => void): void => {
    pickedActionRef.current = action;
    setIsOpen(false);
  }, []);

  /**
   * Run the picked action once the sheet closed: some open a modal of their own, which iOS cannot present while the sheet still
   * slides away.
   */
  const runPickedAction = useCallback((): void => {
    const action = pickedActionRef.current;
    pickedActionRef.current = null;
    if (!action) {
      return;
    }
    if (isIos) {
      setTimeout(action, IOS_SHEET_DISMISS_DELAY_MS);
    } else {
      action();
    }
  }, []);

  const styles = StyleSheet.create({
    addButton: {
      alignItems: 'center',
      borderColor: colors.accentBorder,
      borderRadius: 8,
      borderStyle: 'dashed',
      borderWidth: 2,
      flexDirection: 'row',
      justifyContent: 'center',
      paddingVertical: 12,
    },
    addButtonText: {
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: '600',
      marginLeft: 8,
    },
    group: {
      backgroundColor: taskSheetRaisedColor(colors, 'fit'),
      borderRadius: isIos ? 12 : 16,
      overflow: 'hidden',
    },
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 16,
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    rowPressed: {
      backgroundColor: colors.accentBorder,
    },
    rowText: {
      color: colors.text,
      flex: 1,
      fontSize: 16,
    },
    separator: {
      backgroundColor: colors.accentBorder,
      height: StyleSheet.hairlineWidth,
      marginLeft: TEXT_INSET,
    },
  });

  /**
   * Build menu options based on optional system fields and sections.
   */
  const menuOptions = useMemo((): MenuOption[] => {
    const options: MenuOption[] = [];

    // Add optional system fields that are not currently visible
    optionalSystemFields.forEach(field => {
      if (!visibleFieldKeys.has(field.FieldKey)) {
        options.push({
          key: field.FieldKey,
          label: t(getFieldLabelKey(field.FieldKey), { defaultValue: field.FieldKey }),
          icon: getFieldIcon(field.Category),
          action: (): void => pick(() => callbacks.onAddSystemField(field.FieldKey)),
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
          action: (): void => pick(section.onAdd),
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
        <MaterialIcons name="add" size={24} color={colors.textMuted} />
        <ThemedText style={styles.addButtonText}>
          {t('itemTypes.addField')}
        </ThemedText>
      </RobustPressable>

      <TaskSheet isOpen={isOpen} onClose={() => setIsOpen(false)} onDismiss={runPickedAction} title={t('itemTypes.addField')} size="fit" scrollable testID="add-field-sheet">
        <View style={styles.group}>
          {menuOptions.map((option, index) => (
            <React.Fragment key={option.key}>
              {index > 0 && <View style={styles.separator} />}
              <Pressable style={({ pressed }) => [styles.row, isIos && pressed && styles.rowPressed]} android_ripple={{ color: colors.accentBorder }} onPress={option.action} accessibilityRole="button" testID={`add-field-${option.key}`}>
                <UiIcon name={option.icon} size={22} color={colors.textMuted} />
                <ThemedText style={styles.rowText}>{option.label}</ThemedText>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      </TaskSheet>
    </>
  );
};
