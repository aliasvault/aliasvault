import { unlockKeyForChallenge } from '@aliasvault/client/auth/DerivationSettings';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { CapabilityKeys, DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH } from '@aliasvault/models/webapi';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, KeyboardAvoidingView, Platform } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';

import LoadingOverlay from '@/components/LoadingOverlay';
import { ThemedButton } from '@/components/themed/ThemedButton';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedTextInput } from '@/components/themed/ThemedTextInput';
import { UsernameDisplay } from '@/components/ui/UsernameDisplay';
import { useApp } from '@/context/AppContext';
import { useCapabilities } from '@/context/CapabilityContext';
import { useDialog } from '@/context/DialogContext';
import { useWebApi } from '@/context/WebApiContext';
import NativeVaultManager from '@/specs/NativeVaultManager';

import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';
import type { DeleteAccountInitiateRequest, DeleteAccountInitiateResponse, DeleteAccountRequest } from '@aliasvault/models/webapi';

/**
 * Delete account screen.
 */
export default function DeleteAccountScreen(): React.ReactNode {
  const colors = useColors();
  const webApi = useWebApi();
  const { username, verifyPassword, logout } = useApp();
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useDialog();
  const headerHeight = useHeaderHeight();
  const hasCapability = useCapabilities();

  const [confirmUsername, setConfirmUsername] = useState('');
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [step, setStep] = useState<'username' | 'password'>('username');

  const styles = StyleSheet.create({
    button: {
      marginTop: 16,
    },
    feedbackDescription: {
      color: colors.textMuted,
      fontSize: 12,
      marginTop: 6,
    },
    feedbackInput: {
      minHeight: 80,
      textAlignVertical: 'top',
    },
    form: {
      backgroundColor: colors.accentBackground,
      borderColor: colors.accentBorder,
      borderRadius: 12,
      borderWidth: 1,
      marginTop: 20,
      padding: 20,
    },
    headerText: {
      color: colors.textMuted,
      fontSize: 13,
      marginBottom: 16,
    },
    inputContainer: {
      marginTop: 10,
    },
    keyboardAvoidingView: {
      flex: 1,
    },
    label: {
      color: colors.text,
      fontSize: 16,
      fontWeight: '500',
      marginBottom: 8,
    },
    warningIcon: {
      alignSelf:'flex-start',
      color: colors.errorText,
      fontSize: 16,
    },
    warningItem: {
      alignItems: 'center',
      flexDirection: 'row',
      marginBottom: 10,
      paddingLeft: 8,
    },
    warningItemText: {
      color: colors.text,
      flex: 1,
      fontSize: 14,
      marginLeft: 8,
    },
    warningText: {
      backgroundColor: colors.errorBackground,
      borderColor: colors.errorBorder,
      borderRadius: 12,
      borderWidth: 1,
      color: colors.errorText,
      fontSize: 14,
      marginBottom: 20,
      padding: 16,
      textAlign: 'center',
    },
  });

  /**
   * Handles the username confirmation step
   */
  const handleUsernameSubmit = (): void => {
    if (confirmUsername !== username) {
      showAlert(t('common.error'), t('settings.securitySettings.deleteAccount.usernameDoesNotMatch'));
      return;
    }
    setStep('password');
  };

  /**
   * Handles the account deletion process
   */
  const handleDeleteAccount = async (): Promise<void> => {
    if (!password) {
      showAlert(t('common.error'), t('settings.securitySettings.deleteAccount.enterPassword'));
      return;
    }

    showConfirm(
      t('settings.securitySettings.deleteAccount.deleteAccount'),
      t('settings.securitySettings.deleteAccount.confirmationMessage'),
      t('settings.securitySettings.deleteAccount.deleteAccount'),
      async (): Promise<void> => handleDeleteAccountPress(),
      { confirmStyle: 'destructive' }
    );
  };

  /**
   * Handles the account deletion process
   */
  const handleDeleteAccountPress = async (): Promise<void> => {
    try {
      setIsLoading(true);
      setLoadingStatus(t('common.verifyingPassword'));
      const currentPasswordHashBase64 = await verifyPassword(password);
      if (!currentPasswordHashBase64) {
        showAlert(t('common.error'), t('settings.securitySettings.changePassword.currentPasswordIncorrect'));
        return;
      }

      setLoadingStatus(t('settings.securitySettings.deleteAccount.initiatingDeletion'));

      await new Promise((resolve) => setTimeout(resolve, 500));

      if (!username) {
        throw new Error(t('common.errors.unknownErrorTryAgain'));
      }

      const deleteAccountInitiateRequest: DeleteAccountInitiateRequest = {
        username: username,
      };

      // Get the current salt and server ephemeral
      const data = await webApi.post<DeleteAccountInitiateRequest, DeleteAccountInitiateResponse>('auth/delete-account/initiate', deleteAccountInitiateRequest);
      const currentSalt = data.salt;
      const currentServerEphemeral = data.serverEphemeral;
      
      /**
       * Use srpIdentity from server response if available, otherwise fall back to username.
       * Note: the fallback can be removed in the future after 0.26.0+ is deployed.
       */    
      const srpIdentity = data.srpIdentity ?? username;

      setLoadingStatus(t('settings.securitySettings.deleteAccount.verifyingWithServer'));
      const storedParams = await NativeVaultManager.getUnlockKeyDerivationParams();
      const proofUnlockKeyBase64 = storedParams
        ? await unlockKeyForChallenge(data, JSON.parse(storedParams) as UnlockKeyDerivationParams, currentPasswordHashBase64, (salt, encryptionType, encryptionSettings) => NativeVaultManager.deriveKeyFromPassword(password, salt, encryptionType, encryptionSettings))
        : currentPasswordHashBase64;

      // The SRP password hash the account's encryption type makes from the unlock key.
      const currentPasswordHashString = await SrpAuthService.srpPasswordHash(proofUnlockKeyBase64, data.encryptionType);

      // Derive the SRP client proof to authenticate the deletion with the server.
      const clientProof = await SrpAuthService.deriveClientProof(
        currentSalt,
        srpIdentity,
        currentPasswordHashString,
        currentServerEphemeral
      );

      const deleteAccountRequest: DeleteAccountRequest = {
        username: username,
        clientPublicEphemeral: clientProof.clientPublicEphemeral,
        clientSessionProof: clientProof.clientSessionProof,
        feedbackComment: feedback.trim() || undefined,
      };

      setLoadingStatus(t('settings.securitySettings.deleteAccount.deletingAccount'));
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // Send final delete request with SRP proof.
      await webApi.post('auth/delete-account/confirm', deleteAccountRequest);

      // Logout silently and navigate to login screen.
      await logout(t('settings.securitySettings.deleteAccount.accountDeleted'));
      router.replace('/login');
    } catch (error) {
      console.error('Error deleting account:', error);
      showAlert(t('common.error'), t('settings.securitySettings.deleteAccount.failedToDelete'));
    } finally {
      setIsLoading(false);
      setLoadingStatus(null);
    }
  };

  /**
   * Renders a warning item with a bullet point.
   * Called inline (not as a JSX component) to avoid creating a new component on every render.
   * @param text - The warning text to display
   * @returns The warning item JSX
   */
  const renderWarningItem = (text: string): React.ReactNode => (
    <View style={styles.warningItem}>
      <ThemedText style={styles.warningIcon}>•</ThemedText>
      <ThemedText style={styles.warningItemText}>{text}</ThemedText>
    </View>
  );

  /**
   * Renders the delete account screen
   * @returns A React component
   */
  return (
    <>
      {isLoading && <LoadingOverlay status={loadingStatus ?? ''} />}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'android' ? headerHeight : 0}
        style={styles.keyboardAvoidingView}
      >
        <ThemedContainer>
          <ThemedScrollView>
            <ThemedText style={styles.headerText}>
              {t('settings.securitySettings.deleteAccount.headerText')}
            </ThemedText>
            <UsernameDisplay />
            <View style={styles.form}>
              {step === 'username' ? (
                <>
                  <ThemedText style={styles.warningText}>
                    {t('settings.securitySettings.deleteAccount.warningText')}
                  </ThemedText>
                  {renderWarningItem(t('settings.securitySettings.deleteAccount.warningVaults'))}
                  {renderWarningItem(t('settings.securitySettings.deleteAccount.warningAliases'))}
                  {renderWarningItem(t('settings.securitySettings.deleteAccount.warningRecovery'))}
                  <View style={styles.inputContainer}>
                    <ThemedText style={styles.label}>{t('settings.securitySettings.deleteAccount.enterUsername')}</ThemedText>
                    <ThemedTextInput
                      value={confirmUsername}
                      onChangeText={setConfirmUsername}
                      placeholder={t('settings.securitySettings.deleteAccount.enterUsername')}
                      autoCapitalize="none"
                    />
                  </View>
                  {hasCapability(CapabilityKeys.AccountDeletionFeedback) && (
                    <View style={styles.inputContainer}>
                      <ThemedText style={styles.label}>{t('settings.securitySettings.deleteAccount.feedbackLabel')}</ThemedText>
                      <ThemedTextInput
                        value={feedback}
                        onChangeText={setFeedback}
                        multiline
                        numberOfLines={3}
                        maxLength={DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH}
                        autoCapitalize="sentences"
                        autoCorrect
                        style={styles.feedbackInput}
                      />
                      <ThemedText style={styles.feedbackDescription}>{t('settings.securitySettings.deleteAccount.feedbackDescription')}</ThemedText>
                    </View>
                  )}
                  <ThemedButton
                    title={t('common.continue')}
                    onPress={handleUsernameSubmit}
                    style={styles.button}
                  />
                </>
              ) : (
                <>
                  <ThemedText style={styles.warningText}>
                    {t('settings.securitySettings.deleteAccount.finalWarning')}
                  </ThemedText>
                  {renderWarningItem(t('settings.securitySettings.deleteAccount.irreversibleWarning'))}
                  <View style={styles.inputContainer}>
                    <ThemedText style={styles.label}>{t('common.password')}</ThemedText>
                    <ThemedTextInput
                      secureTextEntry
                      value={password}
                      onChangeText={setPassword}
                      placeholder={t('settings.securitySettings.deleteAccount.enterPassword')}
                    />
                  </View>
                  <ThemedButton
                    title={t('settings.securitySettings.deleteAccount.deleteAccount')}
                    onPress={handleDeleteAccount}
                    loading={isLoading}
                    style={styles.button}
                  />
                </>
              )}
            </View>
          </ThemedScrollView>
        </ThemedContainer>
      </KeyboardAvoidingView>
    </>
  );
}