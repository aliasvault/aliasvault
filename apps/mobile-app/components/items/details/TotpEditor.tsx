import { Ionicons } from '@expo/vector-icons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, StyleSheet, TextInput, TouchableOpacity, Platform } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { TaskSheet, TaskSheetOptionList, TaskSheetSection, useAfterTaskSheetDismiss } from '@/components/common/TaskSheet';
import { TotpAdvancedFields, TotpSettingsButton } from '@/components/items/details/TotpAdvancedFields';
import { ThemedText } from '@/components/themed/ThemedText';
import { useDialog } from '@/context/DialogContext';
import { useColors } from '@/hooks/useColorScheme';
import NativeVaultManager from '@/specs/NativeVaultManager';
import type { TotpCode } from '@aliasvault/models/vault';
import { OTPAUTH_URI_PREFIX, STEAM_URI_PREFIX, buildOtpAuthUri, hasCustomTotpParameters, otpAuthDisplayName, parseOtpAuthUri, resolveTotpEntry, totpAdvancedValues, totpParametersFrom, type TotpAdvancedValues } from '@aliasvault/client/items/OtpAuthUri';

type TotpFormData = {
  name: string;
  secretKey: string;
}

type TotpEditorProps = {
  totpCodes: TotpCode[];
  onTotpCodesChange: (totpCodes: TotpCode[]) => void;
  originalTotpCodeIds: string[];
  /** Called when the add button in the header is pressed */
  onAddPress?: () => void;
  /** Ref callback to expose the showAddForm function to parent */
  showAddFormRef?: React.MutableRefObject<(() => void) | null>;
  /** Item display name for QR code generation (issuer) */
  itemDisplayName?: string;
  /** Item username/email for QR code generation (account name) */
  itemUsername?: string;
}

/**
 * Component for editing TOTP codes for a credential.
 */
export const TotpEditor: React.FC<TotpEditorProps> = ({
  totpCodes,
  onTotpCodesChange,
  originalTotpCodeIds,
  showAddFormRef,
  itemDisplayName,
  itemUsername
}) => {
  const { t } = useTranslation();
  const colors = useColors();
  const { showConfirm, showAlert } = useDialog();
  const [isAddChoiceOpen, setIsAddChoiceOpen] = useState(false);
  const [isAddFormVisible, setIsAddFormVisible] = useState(false);
  const [formData, setFormData] = useState<TotpFormData>({ name: '', secretKey: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [showNameField, setShowNameField] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingTotpCode, setEditingTotpCode] = useState<TotpCode | null>(null);
  const [editName, setEditName] = useState('');
  const [showEditNameField, setShowEditNameField] = useState(false);
  const [editSecret, setEditSecret] = useState('');
  const [advanced, setAdvanced] = useState<TotpAdvancedValues>(totpAdvancedValues());
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [editAdvanced, setEditAdvanced] = useState<TotpAdvancedValues>(totpAdvancedValues());
  const [showEditAdvanced, setShowEditAdvanced] = useState(false);
  const [showQrCode, setShowQrCode] = useState(false);
  const hasLaunchedScanner = React.useRef(false);
  const { runAfterDismiss, onDismiss: onAddChoiceDismiss } = useAfterTaskSheetDismiss();

  /**
   * Shows the add choice sheet (scan QR code or enter manually)
   */
  const showAddChoice = (): void => {
    setIsAddChoiceOpen(true);
  };

  /**
   * Closes the add choice sheet and runs the picked way to add once it is gone: the scanner and the form present themselves.
   */
  const pickAddChoice = (action: () => void): void => {
    runAfterDismiss(action);
    setIsAddChoiceOpen(false);
  };

  /**
   * Closes the add choice sheet, then opens the QR code scanner.
   */
  const pickScanQrCode = (): void => pickAddChoice(() => void launchQRScanner());

  /**
   * Closes the add choice sheet, then opens the manual entry form.
   */
  const pickEnterManually = (): void => pickAddChoice(showManualEntryForm);

  /**
   * Shows the manual entry form
   */
  const showManualEntryForm = (): void => {
    setFormData({ name: '', secretKey: '' });
    setFormError(null);
    setShowNameField(false);
    setAdvanced(totpAdvancedValues());
    setShowAdvanced(false);
    setIsAddFormVisible(true);
  };

  /**
   * Launches the QR code scanner for TOTP
   */
  const launchQRScanner = React.useCallback(async (): Promise<void> => {
    // Prevent multiple scanner launches
    if (hasLaunchedScanner.current) {
      return;
    }

    hasLaunchedScanner.current = true;

    try {
      // Scan QR code with otpauth:// and steam:// prefix filter
      const scannedData = await NativeVaultManager.scanQRCode([OTPAUTH_URI_PREFIX, STEAM_URI_PREFIX], t('totp.scanQrCode'));

      if (scannedData) {
        // Parse the otpauth:// URL
        const parsed = parseOtpAuthUri(scannedData);
        if (parsed) {
          const secretKey = parsed.secret.replace(/\s/g, '').replace(/=+$/, '');
          const name = otpAuthDisplayName(parsed);

          const newTotpCode: TotpCode = {
            Id: crypto.randomUUID(),
            Name: name,
            SecretKey: secretKey,
            Algorithm: parsed.algorithm,
            Digits: parsed.digits,
            Period: parsed.period,
            ItemId: '' // Will be set when saving the item
          };

          const updatedTotpCodes = [...totpCodes, newTotpCode];
          onTotpCodesChange(updatedTotpCodes);
        } else {
          showAlert(t('common.error'), t('totp.errors.scanFailed'));
        }
      }
      // If scannedData is null, user cancelled - just close without error
    } catch (error) {
      console.error('QR scan error:', error);
      showAlert(t('common.error'), t('totp.errors.scanFailed'));
    } finally {
      // Reset the ref to allow future scans
      hasLaunchedScanner.current = false;
    }
  }, [totpCodes, onTotpCodesChange, t, showAlert]);

  // Expose showAddChoice to parent via ref
  React.useEffect(() => {
    if (showAddFormRef) {
      showAddFormRef.current = showAddChoice;
    }
    return () => {
      if (showAddFormRef) {
        showAddFormRef.current = null;
      }
    };
  }, [showAddFormRef]);

  /**
   * Updates the secret; a pasted otpauth URI also fills the advanced fields with its parameters.
   */
  const updateSecretKey = (secretKey: string): void => {
    setFormData({ ...formData, secretKey });
    const parsed = parseOtpAuthUri(secretKey);
    if (parsed) {
      const parameters = { Algorithm: parsed.algorithm, Digits: parsed.digits, Period: parsed.period };
      setAdvanced(totpAdvancedValues(parameters));
      if (hasCustomTotpParameters(parameters)) {
        setShowAdvanced(true);
      }
    }
  };

  /**
   * Hides the add form
   */
  const hideAddForm = (): void => {
    setIsAddFormVisible(false);
    setFormData({ name: '', secretKey: '' });
    setFormError(null);
    setShowNameField(false);
  };

  /**
   * Hides the optional name field again and clears any entered value
   */
  const hideNameField = (): void => {
    setFormData({ ...formData, name: '' });
    setShowNameField(false);
  };

  /**
   * Handles adding a new TOTP code
   */
  const handleAddTotpCode = (): void => {
    setFormError(null);

    // Validate required fields
    if (!formData.secretKey) {
      setFormError(t('validation.required'));
      return;
    }

    const entry = resolveTotpEntry(formData.secretKey, formData.name, advanced);
    if (!entry) {
      setFormError(t('totp.errors.invalidSecretKey'));
      return;
    }

    const newTotpCode: TotpCode = {
      Id: crypto.randomUUID(),
      Name: entry.name,
      SecretKey: entry.secretKey,
      Algorithm: entry.algorithm,
      Digits: entry.digits,
      Period: entry.period,
      ItemId: '' // Will be set when saving the item
    };

    onTotpCodesChange([...totpCodes, newTotpCode]);
    hideAddForm();
  };

  /**
   * Initiates the delete process for a TOTP code
   */
  const initiateTotpDelete = (totpCode: TotpCode): void => {
    showConfirm(
      t('items.deleteItem'),
      t('common.deleteItemConfirmDescription'),
      t('common.delete'),
      () => confirmDeleteTotpCode(totpCode),
      { confirmStyle: 'destructive' }
    );
  };

  /**
   * Confirms deletion of a TOTP code
   */
  const confirmDeleteTotpCode = (totpCode: TotpCode): void => {
    // Check if this TOTP code was part of the original set
    const wasOriginal = originalTotpCodeIds.includes(totpCode.Id);

    let updatedTotpCodes: TotpCode[];
    if (wasOriginal) {
      // Mark as deleted (soft delete for syncing)
      updatedTotpCodes = totpCodes.map(tc =>
        tc.Id === totpCode.Id
          ? { ...tc, IsDeleted: true }
          : tc
      );
    } else {
      // Hard delete (remove from array)
      updatedTotpCodes = totpCodes.filter(tc => tc.Id !== totpCode.Id);
    }

    onTotpCodesChange(updatedTotpCodes);
  };

  /**
   * Shows the edit sheet for a TOTP code
   */
  const showEditModal = (totpCode: TotpCode): void => {
    setEditingTotpCode(totpCode);
    // Only reveal the name field when a name was actually set.
    setEditName(totpCode.Name);
    setShowEditNameField(!!totpCode.Name);
    setEditSecret(totpCode.SecretKey);
    setEditAdvanced(totpAdvancedValues(totpCode));
    setShowEditAdvanced(hasCustomTotpParameters(totpCode));
    setShowQrCode(false);
    setIsEditModalOpen(true);
  };

  /**
   * Closes the edit sheet
   */
  const closeEditModal = (): void => {
    setIsEditModalOpen(false);
    setEditingTotpCode(null);
    setEditName('');
    setShowEditNameField(false);
    setEditSecret('');
    setShowQrCode(false);
  };

  /**
   * Hides the edit name field again and clears any entered value so the code
   * falls back to the default name on save.
   */
  const hideEditNameField = (): void => {
    setEditName('');
    setShowEditNameField(false);
  };

  /**
   * Saves the edited TOTP code
   */
  const saveEditedTotpCode = (): void => {
    if (!editingTotpCode) {
      return;
    }

    // The name is optional; store it as-is (blank when the user left it empty).
    const finalName = editName.trim();

    const updatedTotpCodes = totpCodes.map(tc =>
      tc.Id === editingTotpCode.Id
        ? { ...tc, Name: finalName, SecretKey: editSecret, ...totpParametersFrom(editAdvanced) }
        : tc
    );

    onTotpCodesChange(updatedTotpCodes);
    closeEditModal();
  };

  /**
   * Toggles the QR code visibility in the edit sheet
   */
  const toggleQrCode = (): void => {
    setShowQrCode(!showQrCode);
  };

  // Filter out deleted TOTP codes for display
  const activeTotpCodes = totpCodes.filter(tc => !tc.IsDeleted);
  const hasActiveTotpCodes = activeTotpCodes.length > 0;

  const styles = StyleSheet.create({
    actionButtons: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
    },
    addButton: {
      alignItems: 'center',
      backgroundColor: colors.primary,
      borderRadius: 8,
      height: 35,
      justifyContent: 'center',
      marginTop: 8,
      width: '100%',
    },
    addButtonCompact: {
      alignItems: 'center',
      backgroundColor: colors.primary,
      borderRadius: 8,
      height: 35,
      justifyContent: 'center',
      width: 35,
    },
    addNameLink: {
      color: colors.primary,
      fontSize: 14,
      fontWeight: '600',
      marginTop: 16,
    },
    codeItem: {
      alignItems: 'center',
      backgroundColor: colors.background,
      borderRadius: 8,
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 8,
      padding: 12,
    },
    codeName: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '600',
    },
    deleteButton: {
      padding: 4,
    },
    editButton: {
      padding: 4,
    },
    errorText: {
      color: colors.destructive,
      fontSize: 12,
      marginTop: 4,
    },
    fieldLabel: {
      color: colors.textMuted,
      fontSize: 12,
    },
    input: {
      backgroundColor: colors.background,
      borderColor: colors.accentBorder,
      borderRadius: 6,
      borderWidth: 1,
      color: colors.text,
      fontSize: 16,
      padding: 10,
    },
    inputError: {
      borderColor: colors.destructive,
    },
    instructions: {
      color: colors.textMuted,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: 16,
    },
    labelActions: {
      alignItems: 'center',
      flexDirection: 'row',
    },
    labelRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    monospace: {
      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    nameRow: {
      marginTop: 16,
    },
    qrCodeButton: {
      padding: 4,
    },
    qrCodeContainer: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: 'white',
      borderRadius: 8,
      marginTop: 16,
      padding: 16,
    },
    removeNameButton: {
      padding: 4,
    },
    saveToViewText: {
      color: colors.textMuted,
      fontSize: 12,
    },
  });

  /**
   * The optional name field, or the link that reveals it.
   */
  const renderNameField = (name: string, onChangeName: (name: string) => void, isShown: boolean, onShow: () => void, onHide: () => void): React.ReactNode => (isShown ? (
    <View style={styles.nameRow}>
      <View style={styles.labelRow}>
        <ThemedText style={styles.fieldLabel}>{t('totp.nameOptional')}</ThemedText>
        <TouchableOpacity style={styles.removeNameButton} onPress={onHide} accessibilityRole="button" accessibilityLabel={t('common.remove')}>
          <MaterialIcons name="close" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </View>
      <TextInput style={styles.input} placeholder={t('totp.nameOptional')} placeholderTextColor={colors.placeholder} value={name} onChangeText={onChangeName} autoCapitalize="words" autoFocus />
    </View>
  ) : (
    <TouchableOpacity onPress={onShow} accessibilityRole="button">
      <ThemedText style={styles.addNameLink}>{t('totp.addName')}</ThemedText>
    </TouchableOpacity>
  ));

  return (
    <View>
      {/* Show inline add button only if parent is not handling it via showAddFormRef */}
      {!showAddFormRef && !hasActiveTotpCodes && (
        <TouchableOpacity
          style={styles.addButton}
          onPress={showAddChoice}
        >
          <Ionicons name="add" size={24} color={colors.background} />
        </TouchableOpacity>
      )}

      {!showAddFormRef && hasActiveTotpCodes && (
        <TouchableOpacity
          style={styles.addButtonCompact}
          onPress={showAddChoice}
        >
          <Ionicons name="add" size={24} color={colors.background} />
        </TouchableOpacity>
      )}

      {hasActiveTotpCodes && (
        <View>
          {activeTotpCodes.map(totpCode => (
            <View key={totpCode.Id} style={styles.codeItem}>
              <View style={{ flex: 1 }}>
                <ThemedText style={styles.codeName}>
                  {totpCode.Name || t('totp.defaultName')}
                </ThemedText>
                <ThemedText style={styles.saveToViewText}>
                  {t('totp.saveToViewCode')}
                </ThemedText>
              </View>
              <View style={styles.actionButtons}>
                <TouchableOpacity
                  style={styles.editButton}
                  onPress={() => showEditModal(totpCode)}
                >
                  <Ionicons name="pencil-outline" size={20} color={colors.textMuted} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.deleteButton}
                  onPress={() => initiateTotpDelete(totpCode)}
                >
                  <Ionicons name="trash" size={20} color={colors.destructive} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* How to add a code: scan a QR code or enter the secret key. */}
      <TaskSheet isOpen={isAddChoiceOpen} onClose={() => setIsAddChoiceOpen(false)} onDismiss={onAddChoiceDismiss} title={t('totp.addCode')} size="fit" testID="totp-add-choice-sheet">
        <TaskSheetOptionList options={[
          { key: 'scan', label: t('totp.scanQrCode'), icon: 'qrcode', onPress: pickScanQrCode, testID: 'totp-add-scan' },
          { key: 'manual', label: t('totp.enterManually'), icon: 'keyboard', onPress: pickEnterManually, testID: 'totp-add-manual' },
        ]} />
      </TaskSheet>

      <TaskSheet isOpen={isAddFormVisible} onClose={hideAddForm} title={t('totp.addCode')} primaryAction={{ label: t('common.add'), onPress: handleAddTotpCode, disabled: formData.secretKey.trim() === '' }} scrollable testID="totp-add-sheet">
        <ThemedText style={styles.instructions}>{t('totp.instructions')}</ThemedText>
        <TaskSheetSection>
          <View style={styles.labelRow}>
            <ThemedText style={styles.fieldLabel}>{t('totp.secretKey')}</ThemedText>
            <TotpSettingsButton isOpen={showAdvanced} onToggle={() => setShowAdvanced(!showAdvanced)} />
          </View>
          <TextInput
            style={[styles.input, formError && styles.inputError]}
            placeholderTextColor={colors.placeholder}
            value={formData.secretKey}
            onChangeText={updateSecretKey}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
            multiline
          />
          <TotpAdvancedFields values={advanced} onChange={setAdvanced} isOpen={showAdvanced} onOpen={() => setShowAdvanced(true)} />
          {formError && <ThemedText style={styles.errorText}>{formError}</ThemedText>}
          {/* Name is optional and hidden by default; revealed on demand since most codes don't need one. */}
          {renderNameField(formData.name, name => setFormData({ ...formData, name }), showNameField, () => setShowNameField(true), hideNameField)}
        </TaskSheetSection>
      </TaskSheet>

      <TaskSheet isOpen={isEditModalOpen} onClose={closeEditModal} title={t('common.edit')} primaryAction={{ label: t('common.save'), onPress: saveEditedTotpCode, disabled: editSecret.trim() === '' }} scrollable testID="totp-edit-sheet">
        {editingTotpCode && (
          <>
            <TaskSheetSection>
              <View style={styles.labelRow}>
                <ThemedText style={styles.fieldLabel}>{t('totp.secretKey')}</ThemedText>
                <View style={styles.labelActions}>
                  <TotpSettingsButton isOpen={showEditAdvanced} onToggle={() => setShowEditAdvanced(!showEditAdvanced)} />
                  <TouchableOpacity onPress={toggleQrCode} style={styles.qrCodeButton} accessibilityRole="button" accessibilityLabel={t('common.qrCode')} accessibilityState={{ selected: showQrCode }}>
                    <Ionicons name="qr-code-outline" size={20} color={showQrCode ? colors.primary : colors.textMuted} />
                  </TouchableOpacity>
                </View>
              </View>
              <TextInput
                style={[styles.input, styles.monospace]}
                placeholder={t('totp.secretKey')}
                placeholderTextColor={colors.placeholder}
                value={editSecret}
                onChangeText={setEditSecret}
                autoCapitalize="characters"
                autoCorrect={false}
                multiline
              />
              <TotpAdvancedFields values={editAdvanced} onChange={setEditAdvanced} isOpen={showEditAdvanced} onOpen={() => setShowEditAdvanced(true)} />
              {/* Name is optional; hidden by default unless a custom name was set. */}
              {renderNameField(editName, setEditName, showEditNameField, () => setShowEditNameField(true), hideEditNameField)}
            </TaskSheetSection>

            {showQrCode && (
              <View style={styles.qrCodeContainer}>
                <QRCode
                  value={(() => {
                    const issuer = itemDisplayName || 'AliasVault';
                    const accountName = itemUsername || editingTotpCode.Name;
                    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
                    return buildOtpAuthUri(label, editingTotpCode.SecretKey, issuer, editingTotpCode);
                  })()}
                  size={200}
                  backgroundColor="white"
                  color="black"
                />
              </View>
            )}
          </>
        )}
      </TaskSheet>
    </View>
  );
};
