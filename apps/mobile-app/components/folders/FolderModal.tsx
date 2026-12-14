import * as Haptics from 'expo-haptics';
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { HapticsUtility } from '@/utils/HapticsUtility';

import { useColors } from '@/hooks/useColorScheme';
import { TaskSheet, TaskSheetSection } from '@/components/common/TaskSheet';
import { FolderIcon } from '@/components/folders/FolderIcon';
import { FormField } from '@/components/form/FormField';

interface IFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (folderName: string) => Promise<void>;
  initialName?: string;
  mode: 'create' | 'edit';
  maxLength?: number;
  /** Renaming a shared folder: shows the shared folder icon. */
  isShared?: boolean;
}

/**
 * Asks for the name of a new or renamed folder in a full task sheet, laid out like a new album in Photos: the folder icon above the
 * name field, in the form field style of the rest of the app.
 */
export const FolderModal: React.FC<IFolderModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialName = '',
  mode,
  maxLength,
  isShared = false,
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [folderName, setFolderName] = useState(initialName);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFolderName(initialName);
      setError(null);
    }
  }, [isOpen, initialName]);

  /**
   * Handle the form submission.
   */
  const handleSubmit = async (): Promise<void> => {
    const trimmedName = folderName.trim();
    if (!trimmedName) {
      setError(t('validation.required'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await onSave(trimmedName);
      HapticsUtility.notification(Haptics.NotificationFeedbackType.Success);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message.length > 0 ? err.message : t('common.errors.unknownErrorTryAgain'));
      console.error('Error saving folder:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const styles = StyleSheet.create({
    icon: {
      alignItems: 'center',
      marginBottom: 28,
      marginTop: 28,
    },
  });

  return (
    <TaskSheet
      isOpen={isOpen}
      onClose={onClose}
      title={mode === 'create' ? t('items.folders.createFolder') : t('items.folders.editFolder')}
      primaryAction={{ label: mode === 'create' ? t('common.add') : t('common.save'), onPress: () => void handleSubmit(), disabled: folderName.trim() === '' }}
      busy={isSubmitting}
      scrollable
      testID="folder-sheet"
    >
      <View style={styles.icon}>
        <FolderIcon isShared={isShared} size={72} color={colors.tint} />
      </View>
      <TaskSheetSection>
        <FormField
          label={t('items.folders.folderName')}
          value={folderName}
          onChangeText={setFolderName}
          placeholder={t('items.folders.folderNamePlaceholder')}
          maxLength={maxLength}
          autoFocus
          autoCapitalize="sentences"
          returnKeyType="done"
          onSubmitEditing={() => void handleSubmit()}
          editable={!isSubmitting}
          error={error ?? undefined}
          testID="folder-name-input"
        />
      </TaskSheetSection>
    </TaskSheet>
  );
};

export default FolderModal;
