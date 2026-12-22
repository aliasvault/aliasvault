import { AccountDeletionService } from '@aliasvault/client/auth/AccountDeletionService';
import { unlockKeyForChallenge } from '@aliasvault/client/auth/DerivationSettings';
import { SrpAuthService } from '@aliasvault/client/auth/SrpAuthService';
import { CapabilityKeys, DELETE_ACCOUNT_FEEDBACK_MAX_LENGTH } from '@aliasvault/models/webapi';
import { Ionicons } from '@expo/vector-icons';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { StyleSheet, Text, View, KeyboardAvoidingView, Platform } from 'react-native';

import { useColors } from '@/hooks/useColorScheme';
import { useLogout } from '@/hooks/useLogout';

import LoadingOverlay from '@/components/LoadingOverlay';
import { ThemedButton } from '@/components/themed/ThemedButton';
import { ThemedContainer } from '@/components/themed/ThemedContainer';
import { ThemedScrollView } from '@/components/themed/ThemedScrollView';
import { ThemedText } from '@/components/themed/ThemedText';
import { ThemedTextInput } from '@/components/themed/ThemedTextInput';
import { StepProgress } from '@/components/ui/StepProgress';
import { useApp } from '@/context/AppContext';
import { useCapabilities } from '@/context/CapabilityContext';
import { useDialog } from '@/context/DialogContext';
import { useWebApi } from '@/context/WebApiContext';
import NativeVaultManager from '@/specs/NativeVaultManager';

import type { UnlockKeyDerivationParams } from '@aliasvault/models/metadata';
import type { DeleteAccountInitiateRequest, DeleteAccountInitiateResponse, DeleteAccountRequest } from '@aliasvault/models/webapi';

const STEP_COUNT = 2;

/**
 * Delete account screen: confirm the username, then prove the password over SRP and delete.
 */
export default function DeleteAccountScreen(): React.ReactNode {
  const colors = useColors();
  const webApi = useWebApi();
  const { username, verifyPassword } = useApp();
  const { logoutForced } = useLogout();
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useDialog();
  const headerHeight = useHeaderHeight();
  const hasCapability = useCapabilities();

  const [confirmUsername, setConfirmUsername] = useState('');
  const [password, setPassword] = useState('');
  const [feedback, setFeedback] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const usernameMatches = !!username && confirmUsername.trim().toLowerCase() === username.toLowerCase();

  const styles = StyleSheet.create({
    bulletIcon: {
      color: colors.textMuted,
      fontSize: 14,
    },
    bulletItem: {
      flexDirection: 'row',
      marginBottom: 8,
      paddingLeft: 4,
    },
    bulletText: {
      color: colors.text,
      flex: 1,
      fontSize: 14,
      marginLeft: 8,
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
      borderRadius: 10,
      padding: 16,
    },
    inputContainer: {
      marginBottom: 16,
    },
    keyboardAvoidingView: {
      flex: 1,
    },
    label: {
      color: colors.text,
      fontSize: 16,
      marginBottom: 8,
    },
    secondaryButton: {
      marginTop: 10,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: '600',
      marginBottom: 10,
    },
    usernameCode: {
      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
      fontWeight: '700',
    },
    usernameContainer: {
      marginBottom: 16,
      marginTop: 16,
    },
    warning: {
      alignItems: 'center',
      backgroundColor: colors.errorBackground,
      borderColor: colors.errorBorder,
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      gap: 12,
      marginBottom: 16,
      padding: 12,
    },
    warningText: {
      color: colors.errorText,
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
    },
  });

  /**
   * First step: continue once the typed username matches the account and the server allows the deletion.
   */
  const handleUsernameSubmit = async (): Promise<void> => {
    if (!usernameMatches || isChecking) {
      return;
    }
    setIsChecking(true);
    const message = await AccountDeletionService.getRefusal(webApi, t, t('settings.securitySettings.deleteAccount.failedToDelete'));
    setIsChecking(false);
    setRefusal(message);
    if (!message) {
      setStep(2);
    }
  };

  /**
   * Second step: ask a last confirmation, then delete.
   */
  const handleDeleteAccount = async (): Promise<void> => {
    if (!password) {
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

      // The account no longer exists: log out without a prompt, which also forgets the username, and confirm on the login screen.
      await logoutForced();
      showAlert(t('common.success'), t('settings.securitySettings.deleteAccount.accountDeleted'));
    } catch (error) {
      console.error('Error deleting account:', error);
      showAlert(t('common.error'), AccountDeletionService.errorMessage(error, t, t('settings.securitySettings.deleteAccount.failedToDelete')));
    } finally {
      setIsLoading(false);
      setLoadingStatus(null);
    }
  };

  /**
   * Renders one bullet of the list of what gets deleted.
   * Called inline (not as a JSX component) to avoid creating a new component on every render.
   * @param text - the bullet text
   */
  const renderBullet = (text: string): React.ReactNode => (
    <View style={styles.bulletItem}>
      <ThemedText style={styles.bulletIcon}>•</ThemedText>
      <ThemedText style={styles.bulletText}>{text}</ThemedText>
    </View>
  );

  /**
   * Renders a red warning box.
   * @param text - the warning text
   */
  const renderWarning = (text: string): React.ReactNode => (
    <View style={styles.warning}>
      <Ionicons name="warning" size={20} color={colors.errorText} />
      <ThemedText style={styles.warningText}>{text}</ThemedText>
    </View>
  );

  // The server refuses to delete the account, so there is nothing to confirm.
  if (refusal) {
    return (
      <ThemedContainer>
        <ThemedScrollView>
          <View style={styles.form}>
            {renderWarning(refusal)}
            <ThemedButton title={t('common.back')} variant="secondary" onPress={() => setRefusal(null)} />
          </View>
        </ThemedScrollView>
      </ThemedContainer>
    );
  }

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
            <View style={styles.form}>
              <StepProgress step={step} total={STEP_COUNT} label={t('common.stepProgress', { current: step, total: STEP_COUNT })} />
              {step === 1 ? (
                <>
                  {renderWarning(t('settings.securitySettings.deleteAccount.permanentActionWarning'))}
                  <ThemedText style={styles.sectionTitle}>{t('common.beforeYouContinue')}</ThemedText>
                  {renderBullet(t('settings.securitySettings.deleteAccount.warningVaults'))}
                  {renderBullet(t('settings.securitySettings.deleteAccount.warningAliasesUnusable'))}
                  {renderBullet(t('settings.securitySettings.deleteAccount.warningRecovery'))}
                  <View style={styles.usernameContainer}>
                    <ThemedText style={styles.label}>
                      <Trans i18nKey="settings.securitySettings.deleteAccount.typeUsernameToConfirm" values={{ username }} components={{ bold: <Text style={styles.usernameCode} /> }} />
                    </ThemedText>
                    <ThemedTextInput
                      value={confirmUsername}
                      onChangeText={setConfirmUsername}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="off"
                      importantForAutofill="no"
                      onSubmitEditing={handleUsernameSubmit}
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
                  <ThemedButton title={t('common.continue')} onPress={handleUsernameSubmit} loading={isChecking} disabled={!usernameMatches} />
                </>
              ) : (
                <>
                  {renderWarning(t('settings.securitySettings.deleteAccount.finalWarning'))}
                  <View style={styles.inputContainer}>
                    <ThemedText style={styles.label}>{t('common.password')}</ThemedText>
                    <ThemedTextInput
                      secureTextEntry
                      value={password}
                      onChangeText={setPassword}
                      placeholder={t('auth.passwordPlaceholder')}
                      autoFocus
                      onSubmitEditing={() => void handleDeleteAccount()}
                    />
                  </View>
                  <ThemedButton title={t('settings.securitySettings.deleteAccount.deleteMyAccount')} onPress={handleDeleteAccount} loading={isLoading} disabled={!password} />
                  <ThemedButton title={t('common.back')} variant="secondary" onPress={() => setStep(1)} style={styles.secondaryButton} />
                </>
              )}
            </View>
          </ThemedScrollView>
        </ThemedContainer>
      </KeyboardAvoidingView>
    </>
  );
}
