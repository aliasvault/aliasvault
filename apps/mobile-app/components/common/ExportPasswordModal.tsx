import { MIN_ACCEPTED_PASSWORD_LENGTH } from '@aliasvault/client/utilities/PasswordStrength';
import React, { useLayoutEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';
import { useTranslation } from '@/hooks/useTranslation';

import { TaskSheet, TaskSheetSection, useAfterTaskSheetDismiss } from '@/components/common/TaskSheet';
import { FormField } from '@/components/form/FormField';
import { PasswordStrengthIndicator } from '@/components/form/PasswordStrengthIndicator';
import { ThemedText } from '@/components/themed/ThemedText';

type ExportPasswordModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (exportPassword: string) => void;
};

/**
 * Asks in a full task sheet for the password an encrypted (.avex) export is protected with.
 */
export const ExportPasswordModal: React.FC<ExportPasswordModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const { t } = useTranslation();
  const colors = useColors();
  const [exportPassword, setExportPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const { runAfterDismiss, onDismiss } = useAfterTaskSheetDismiss();

  useLayoutEffect(() => {
    if (isOpen) {
      setExportPassword('');
      setConfirmPassword('');
    }
  }, [isOpen]);

  const isTooShort = exportPassword.length > 0 && exportPassword.length < MIN_ACCEPTED_PASSWORD_LENGTH;
  const isMismatch = confirmPassword.length > 0 && exportPassword !== confirmPassword;
  const isValid = exportPassword.length >= MIN_ACCEPTED_PASSWORD_LENGTH && exportPassword === confirmPassword;

  /**
   * Close the sheet and hand the password over once it is gone.
   */
  const handleSubmit = (): void => {
    if (!isValid) {
      return;
    }
    const password = exportPassword;
    runAfterDismiss(() => onSubmit(password));
    onClose();
  };

  const styles = StyleSheet.create({
    confirmField: {
      marginTop: 12,
    },
    description: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: 16,
    },
    errorText: {
      color: colors.destructive,
      fontSize: 13,
      marginTop: 12,
    },
  });

  return (
    <TaskSheet
      isOpen={isOpen}
      onClose={onClose}
      onDismiss={onDismiss}
      title={t('importExport.exportEncryptedPasswordTitle')}
      primaryAction={{ label: t('common.create'), onPress: handleSubmit, disabled: !isValid }}
      scrollable
      testID="export-password-sheet"
    >
      <ThemedText style={styles.description}>{t('importExport.exportEncryptedPasswordDescription')}</ThemedText>
      <TaskSheetSection>
        <FormField label={t('importExport.exportPasswordModal.exportPasswordLabel')} value={exportPassword} onChangeText={setExportPassword} secureTextEntry autoFocus autoCapitalize="none" autoCorrect={false} returnKeyType="next" />
        <PasswordStrengthIndicator password={exportPassword} />
        <View style={styles.confirmField}>
          <FormField label={t('importExport.exportPasswordModal.confirmExportPasswordLabel')} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={handleSubmit} />
        </View>
        {isTooShort && <ThemedText style={styles.errorText}>{t('settings.securitySettings.changePassword.passwordTooShort', { minLength: MIN_ACCEPTED_PASSWORD_LENGTH })}</ThemedText>}
        {!isTooShort && isMismatch && <ThemedText style={styles.errorText}>{t('common.errorPasswordMismatch')}</ThemedText>}
      </TaskSheetSection>
    </TaskSheet>
  );
};

export default ExportPasswordModal;
